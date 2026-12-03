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
  userId?: string | number;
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
  max: 600, // máximo 600 requests por IP a cada 15 min (evita falso positivo no uso normal em família)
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

// Rate limiting específico para endpoints de IA (proteção de custo/cota)
export const aiRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutos
  max: 20, // máximo 20 requisições de IA por IP a cada 15 min
  message: { message: "Limite de consultas à IA atingido. Tente novamente em alguns minutos." },
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => {
    logSecurityEvent({
      type: 'RATE_LIMIT_HIT',
      userId: (req.user as any)?.id,
      ip: req.ip || 'unknown',
      userAgent: req.get('User-Agent'),
      details: { endpoint: req.path },
      severity: 'MEDIUM'
    });
    res.status(429).json({ message: "Limite de consultas à IA atingido. Tente novamente em alguns minutos." });
  }
});

// Slow down middleware para reduzir velocidade de requests
export const speedLimiter = slowDown({
  windowMs: 15 * 60 * 1000, // 15 minutos
  delayAfter: 50, // permitir 50 requests rápidos por IP, depois desacelerar
  delayMs: () => 500, // função que retorna 500ms de delay por request após o limite
  validate: { delayMs: false } // desabilitar warning sobre delayMs
});

const SENSITIVE_UNMODIFIED_KEYS = new Set([
  'password',
  'currentPassword',
  'newPassword',
  'confirmPassword',
]);

const FORBIDDEN_OBJECT_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

// Middleware para sanitizar entrada (preservando senhas e bloqueando prototype pollution)
export function sanitizeInput(req: Request, res: Response, next: NextFunction) {
  function sanitizeObject(obj: any, keyName?: string): any {
    if (typeof obj === 'string') {
      if (keyName && SENSITIVE_UNMODIFIED_KEYS.has(keyName)) {
        return obj;
      }
      return obj
        .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
        .replace(/<[^>]*>/g, '')
        .trim();
    }
    if (Array.isArray(obj)) {
      return obj.map(item => sanitizeObject(item));
    }
    if (obj && typeof obj === 'object') {
      const sanitized: Record<string, any> = {};
      for (const key of Object.keys(obj)) {
        if (FORBIDDEN_OBJECT_KEYS.has(key)) {
          continue;
        }
        sanitized[key] = sanitizeObject(obj[key], key);
      }
      return sanitized;
    }
    return obj;
  }

  if (req.body && typeof req.body === 'object') {
    req.body = sanitizeObject(req.body);
  }

  next();
}

// Comparação em tempo constante para tokens de segurança
export function safeTokenEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

// Middleware para validar tokens CSRF personalizados
export function generateCSRFToken(req: Request): string {
  if (!req.session) {
    throw new Error('Session not initialized');
  }
  const existing = (req.session as any).csrfToken;
  if (typeof existing === 'string' && existing.length === 64) {
    return existing;
  }
  const token = crypto.randomBytes(32).toString('hex');
  (req.session as any).csrfToken = token;
  return token;
}

export function validateCSRFToken(req: Request, res: Response, next: NextFunction) {
  // Pular validação para métodos GET, HEAD, OPTIONS
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    return next();
  }

  const rawHeader = req.headers['x-csrf-token'];
  const token = typeof rawHeader === 'string' ? rawHeader : (typeof req.body?._csrf === 'string' ? req.body._csrf : '');
  const sessionToken = req.session && typeof (req.session as any).csrfToken === 'string'
    ? (req.session as any).csrfToken
    : '';

  if (!token || !sessionToken || !safeTokenEqual(token, sessionToken)) {
    logSecurityEvent({
      type: 'SUSPICIOUS_ACTIVITY',
      ip: req.ip || 'unknown',
      userAgent: req.get('User-Agent'),
      details: { reason: 'CSRF token validation failed', endpoint: req.originalUrl || req.path },
      severity: 'HIGH'
    });
    return res.status(403).json({ message: "Token de segurança inválido" });
  }

  next();
}

// Middlewares de segurança que devem rodar ANTES da autenticação e das rotas
export function setupPreAuthSecurity(app: Express) {
  const isDevelopment = process.env.NODE_ENV === 'development';

  app.disable('x-powered-by');

  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
        styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
        fontSrc: ["'self'", "https://fonts.gstatic.com"],
        imgSrc: ["'self'", "data:", "https:"],
        // Allow inline scripts in development for Vite HMR
        scriptSrc: isDevelopment ? ["'self'", "'unsafe-inline'", "'unsafe-eval'"] : ["'self'"],
        connectSrc: isDevelopment ? ["'self'", "wss:", "ws:"] : ["'self'"],
        frameSrc: ["'none'"],
        objectSrc: ["'none'"],
        ...(isDevelopment ? {} : { upgradeInsecureRequests: [] })
      }
    },
    hsts: {
      maxAge: isDevelopment ? 0 : 31536000,
      includeSubDomains: !isDevelopment,
      preload: !isDevelopment
    },
    noSniff: true,
    frameguard: { action: 'deny' },
    referrerPolicy: { policy: "strict-origin-when-cross-origin" }
  }));

  // Aplicar rate limiting global na API
  app.use('/api/', apiRateLimit);
  app.use('/api/', speedLimiter);

  securityLogger.info('Pre-auth security middlewares configured (Helmet, rate limit)');
}

// Configurar middlewares de segurança dependentes de sessão (após setupAuth)
export function setupSecurity(app: Express) {
  // Endpoint para obter token CSRF (deve estar disponível antes das rotas de mutação)
  app.get('/api/csrf-token', (req, res) => {
    if (!req.session) {
      return res.status(500).json({ message: "Sessão não inicializada" });
    }
    const token = generateCSRFToken(req);
    res.setHeader('Cache-Control', 'no-store');
    res.json({ csrfToken: token });
  });

  // Aplicar proteção CSRF a TODAS as rotas de mutação da API (exceto webhooks server-to-server autenticados por API key)
  app.use('/api/', (req, res, next) => {
    if (req.path === '/webhooks/whatsapp-command') {
      return next();
    }
    if (['POST', 'PUT', 'DELETE', 'PATCH'].includes(req.method)) {
      return validateCSRFToken(req, res, next);
    }
    next();
  });

  // Middleware para log de requests sensíveis
  app.use((req, res, next) => {
    if (req.path.startsWith('/api/') && ['POST', 'PUT', 'DELETE', 'PATCH'].includes(req.method)) {
      logSecurityEvent({
        type: 'DATA_ACCESS',
        userId: (req.user as any)?.id,
        ip: req.ip || 'unknown',
        userAgent: req.get('User-Agent'),
        details: { method: req.method, endpoint: req.path },
        severity: 'LOW'
      });
    }
    next();
  });

  securityLogger.info('Post-auth security middlewares configured with global CSRF protection');
}

// Middleware para log de eventos de autenticação
export function logAuthEvent(type: SecurityEvent['type'], req: Request, userId?: string | number, details?: any) {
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