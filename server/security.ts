import { Express, Request, Response, NextFunction } from "express";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import slowDown from "express-slow-down";
import { body, validationResult } from "express-validator";
import winston from "winston";
import crypto from "crypto";

// Configurar logger de segurança
export const securityLogger = winston.createLogger({
  level: 'info',
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.errors({ stack: true }),
    winston.format.json()
  ),
  transports: [
    new winston.transports.Console({
      format: winston.format.combine(
        winston.format.colorize(),
        winston.format.simple()
      )
    })
  ]
});

// Interface para logs de segurança
interface SecurityEvent {
  type: 'AUTH_FAILURE' | 'AUTH_SUCCESS' | 'RATE_LIMIT_HIT' | 'SUSPICIOUS_ACTIVITY' | 'DATA_ACCESS' | 'SESSION_CREATED' | 'SESSION_DESTROYED' | 'PASSWORD_RESET' | 'ACCOUNT_LOCKED';
  userId?: string;
  ip: string;
  userAgent?: string;
  details?: any;
  severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
}

// Função para log de eventos de segurança
export function logSecurityEvent(event: SecurityEvent) {
  securityLogger.info('Security Event', {
    ...event,
    timestamp: new Date().toISOString(),
    eventId: crypto.randomUUID()
  });
}

// Middleware para capturar tentativas de login
const loginAttempts = new Map<string, { count: number; lastAttempt: Date; blocked: boolean }>();

export function trackLoginAttempts(ip: string): boolean {
  const maxAttempts = 5;
  const blockDuration = 15 * 60 * 1000; // 15 minutos
  const resetTime = 60 * 60 * 1000; // 1 hora
  
  const now = new Date();
  const attempt = loginAttempts.get(ip);
  
  if (!attempt) {
    loginAttempts.set(ip, { count: 1, lastAttempt: now, blocked: false });
    return true;
  }
  
  // Reset contador se passou mais de 1 hora
  if (now.getTime() - attempt.lastAttempt.getTime() > resetTime) {
    loginAttempts.set(ip, { count: 1, lastAttempt: now, blocked: false });
    return true;
  }
  
  // Verificar se ainda está bloqueado
  if (attempt.blocked && now.getTime() - attempt.lastAttempt.getTime() < blockDuration) {
    return false;
  }
  
  // Incrementar contador
  attempt.count++;
  attempt.lastAttempt = now;
  
  if (attempt.count >= maxAttempts) {
    attempt.blocked = true;
    logSecurityEvent({
      type: 'ACCOUNT_LOCKED',
      ip,
      details: { attempts: attempt.count },
      severity: 'HIGH'
    });
    return false;
  }
  
  loginAttempts.set(ip, attempt);
  return true;
}

export function resetLoginAttempts(ip: string) {
  loginAttempts.delete(ip);
}

// Rate limiting específico para autenticação
export const authRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutos
  max: 5, // máximo 5 tentativas por IP
  message: { message: "Muitas tentativas de login. Tente novamente em 15 minutos." },
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => {
    logSecurityEvent({
      type: 'RATE_LIMIT_HIT',
      ip: req.ip || 'unknown',
      userAgent: req.get('User-Agent'),
      details: { endpoint: req.path },
      severity: 'MEDIUM'
    });
    res.status(429).json({ message: "Muitas tentativas de login. Tente novamente em 15 minutos." });
  }
});

// Rate limiting geral para API
export const apiRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutos
  max: 100, // máximo 100 requests por IP
  message: { message: "Muitas requisições. Tente novamente em alguns minutos." },
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => {
    logSecurityEvent({
      type: 'RATE_LIMIT_HIT',
      ip: req.ip || 'unknown',
      userAgent: req.get('User-Agent'),
      details: { endpoint: req.path },
      severity: 'MEDIUM'
    });
    res.status(429).json({ message: "Muitas requisições. Tente novamente em alguns minutos." });
  }
});

// Slow down middleware para reduzir velocidade de requests
export const speedLimiter = slowDown({
  windowMs: 15 * 60 * 1000, // 15 minutos
  delayAfter: 50, // permitir 50 requests rápidos por IP, depois desacelerar
  delayMs: () => 500, // função que retorna 500ms de delay por request após o limite
  validate: { delayMs: false } // desabilitar warning sobre delayMs
});

// Middleware para sanitizar entrada
export function sanitizeInput(req: Request, res: Response, next: NextFunction) {
  // Remover tags HTML básicas de todos os strings no body
  function sanitizeObject(obj: any): any {
    if (typeof obj === 'string') {
      return obj.replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
                .replace(/<[^>]*>/g, '')
                .trim();
    }
    if (Array.isArray(obj)) {
      return obj.map(sanitizeObject);
    }
    if (obj && typeof obj === 'object') {
      const sanitized: any = {};
      for (const key in obj) {
        sanitized[key] = sanitizeObject(obj[key]);
      }
      return sanitized;
    }
    return obj;
  }
  
  if (req.body) {
    req.body = sanitizeObject(req.body);
  }
  
  next();
}

// Middleware para validar tokens CSRF personalizados
export function generateCSRFToken(req: Request): string {
  const token = crypto.randomBytes(32).toString('hex');
  if (!req.session) {
    throw new Error('Session not initialized');
  }
  (req.session as any).csrfToken = token;
  return token;
}

export function validateCSRFToken(req: Request, res: Response, next: NextFunction) {
  // Pular validação para métodos GET, HEAD, OPTIONS
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    return next();
  }
  
  const token = req.headers['x-csrf-token'] || req.body._csrf;
  const sessionToken = req.session && (req.session as any).csrfToken;
  
  if (!token || !sessionToken || token !== sessionToken) {
    logSecurityEvent({
      type: 'SUSPICIOUS_ACTIVITY',
      ip: req.ip || 'unknown',
      userAgent: req.get('User-Agent'),
      details: { reason: 'CSRF token validation failed', endpoint: req.path },
      severity: 'HIGH'
    });
    return res.status(403).json({ message: "Token de segurança inválido" });
  }
  
  next();
}

// Configurar todos os middlewares de segurança
export function setupSecurity(app: Express) {
  // Configurar helmet com configurações diferentes para dev/prod
  const isDevelopment = process.env.NODE_ENV === 'development';
  
  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
        fontSrc: ["'self'", "https://fonts.gstatic.com"],
        imgSrc: ["'self'", "data:", "https:"],
        // Allow inline scripts in development for Vite HMR
        scriptSrc: isDevelopment ? ["'self'", "'unsafe-inline'", "'unsafe-eval'"] : ["'self'"],
        connectSrc: ["'self'", "wss:", "ws:"],
        frameSrc: ["'none'"],
        objectSrc: ["'none'"],
        // Only upgrade to HTTPS in production
        ...(isDevelopment ? {} : { upgradeInsecureRequests: [] })
      }
    },
    hsts: {
      maxAge: isDevelopment ? 0 : 31536000, // Disable HSTS in development
      includeSubDomains: !isDevelopment,
      preload: !isDevelopment
    },
    noSniff: true,
    xssFilter: true,
    referrerPolicy: { policy: "strict-origin-when-cross-origin" }
  }));
  
  // Aplicar rate limiting
  app.use('/api/', apiRateLimit);
  app.use('/api/', speedLimiter);
  
  // Sanitizar entrada
  app.use(sanitizeInput);
  
  // **CORREÇÃO CRÍTICA**: Aplicar proteção CSRF a TODAS as rotas de mutação
  app.use('/api/', (req, res, next) => {
    // Aplicar CSRF apenas para métodos que modificam dados
    if (['POST', 'PUT', 'DELETE', 'PATCH'].includes(req.method)) {
      // Exceções para rotas de autenticação que têm CSRF específico
      const authRoutes = ['/api/login', '/api/register', '/api/logout', '/api/forgot-password', '/api/reset-password'];
      const isAuthRoute = authRoutes.some(route => req.path === route);
      
      if (!isAuthRoute) {
        return validateCSRFToken(req, res, next);
      }
    }
    next();
  });
  
  // Middleware para log de requests sensíveis
  app.use((req, res, next) => {
    if (req.path.startsWith('/api/') && ['POST', 'PUT', 'DELETE', 'PATCH'].includes(req.method)) {
      logSecurityEvent({
        type: 'DATA_ACCESS',
        userId: req.user?.id,
        ip: req.ip || 'unknown',
        userAgent: req.get('User-Agent'),
        details: { method: req.method, endpoint: req.path },
        severity: 'LOW'
      });
    }
    next();
  });
  
  // Endpoint para obter token CSRF (deve estar disponível antes das outras rotas)
  app.get('/api/csrf-token', (req, res) => {
    if (!req.session) {
      return res.status(500).json({ message: "Sessão não inicializada" });
    }
    const token = generateCSRFToken(req);
    res.json({ csrfToken: token });
  });
  
  securityLogger.info('Security middlewares configured with global CSRF protection');
}

// Middleware para log de eventos de autenticação
export function logAuthEvent(type: SecurityEvent['type'], req: Request, userId?: string, details?: any) {
  logSecurityEvent({
    type,
    userId,
    ip: req.ip || 'unknown',
    userAgent: req.get('User-Agent'),
    details,
    severity: type === 'AUTH_FAILURE' ? 'MEDIUM' : 'LOW'
  });
}

// Validadores seguros para dados comuns
export const secureValidators = {
  email: [
    body('email')
      .isEmail()
      .normalizeEmail()
      .isLength({ max: 254 })
      .withMessage('Email inválido'),
  ],
  password: [
    body('password')
      .isLength({ min: 8, max: 128 })
      .matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]/)
      .withMessage('Senha deve ter pelo menos 8 caracteres, incluindo maiúscula, minúscula, número e caractere especial'),
  ],
  name: [
    body('firstName').isLength({ min: 1, max: 50 }).trim().withMessage('Nome deve ter entre 1 e 50 caracteres'),
    body('lastName').isLength({ min: 1, max: 50 }).trim().withMessage('Sobrenome deve ter entre 1 e 50 caracteres'),
  ]
};

// Middleware para verificar resultados de validação
export function checkValidationResult(req: Request, res: Response, next: NextFunction) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    logSecurityEvent({
      type: 'SUSPICIOUS_ACTIVITY',
      ip: req.ip || 'unknown',
      userAgent: req.get('User-Agent'),
      details: { reason: 'Validation failed', errors: errors.array(), endpoint: req.path },
      severity: 'LOW'
    });
    return res.status(400).json({ 
      message: "Dados inválidos", 
      errors: errors.array().map(err => err.msg)
    });
  }
  next();
}