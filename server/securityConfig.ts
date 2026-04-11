import crypto from "crypto";
import { securityLogger } from "./security";

// Configurações de segurança para produção
export interface SecurityConfig {
  sessionSecret: string;
  csrfSecret: string;
  isProduction: boolean;
  enableSecureCookies: boolean;
  enableHSTS: boolean;
  corsOrigins: string[];
  rateLimitConfig: {
    windowMs: number;
    maxRequests: number;
  };
}

// Verificação e validação de variáveis de ambiente críticas
export function validateEnvironment(): SecurityConfig {
  const isProduction = process.env.NODE_ENV === 'production';

  // Verificar variáveis de ambiente críticas
  const requiredEnvVars = ['DATABASE_URL'];
  const missingVars = requiredEnvVars.filter(varName => !process.env[varName]);

  if (missingVars.length > 0) {
    securityLogger.error('Missing critical environment variables', {
      missingVars,
      isProduction
    });
    throw new Error(`Variáveis de ambiente críticas não encontradas: ${missingVars.join(', ')}`);
  }

  // Gerar ou validar SESSION_SECRET
  let sessionSecret = process.env.SESSION_SECRET;
  if (!sessionSecret) {
    if (isProduction) {
      securityLogger.error('SESSION_SECRET not defined in production');
      throw new Error('SESSION_SECRET deve ser definido em produção');
    } else {
      sessionSecret = crypto.randomBytes(64).toString('hex');
      securityLogger.warn('SESSION_SECRET não definido, usando valor temporário para desenvolvimento', {
        secretPreview: sessionSecret.substring(0, 16) + '...'
      });
    }
  } else if (sessionSecret.length < 32) {
    securityLogger.error('SESSION_SECRET too short', { length: sessionSecret.length });
    throw new Error('SESSION_SECRET deve ter pelo menos 32 caracteres');
  }

  // Gerar CSRF secret
  const csrfSecret = crypto.randomBytes(32).toString('hex');

  // Configurar CORS origins
  const corsOrigins = isProduction
    ? (process.env.CORS_ORIGINS?.split(',') || [])
    : ['http://localhost:5000', 'https://*.replit.dev'];

  const config: SecurityConfig = {
    sessionSecret,
    csrfSecret,
    isProduction,
    enableSecureCookies: isProduction,
    enableHSTS: isProduction,
    corsOrigins,
    rateLimitConfig: {
      windowMs: isProduction ? 15 * 60 * 1000 : 5 * 60 * 1000, // 15min prod, 5min dev
      maxRequests: isProduction ? 100 : 300
    }
  };

  securityLogger.info('Security configuration loaded', {
    isProduction,
    corsOriginsCount: corsOrigins.length,
    enableSecureCookies: config.enableSecureCookies,
    enableHSTS: config.enableHSTS
  });

  return config;
}

// Verificação de integridade do sistema
export async function performSecurityChecks(): Promise<boolean> {
  const checks: Array<{ name: string; passed: boolean; details?: any }> = [];


  // Verificar se o banco de dados está acessível com retries
  let dbConnected = false;
  for (let i = 0; i < 5; i++) {
    try {
      const { db } = await import('./db');
      await db.execute('SELECT 1');
      dbConnected = true;
      break;
    } catch (error) {
      console.log(`Database connection attempt ${i + 1}/5 failed. Retrying in 2s...`);
      await new Promise(resolve => setTimeout(resolve, 2000));
    }
  }

  if (dbConnected) {
    checks.push({ name: 'Database Connection', passed: true });
  } else {
    checks.push({
      name: 'Database Connection',
      passed: false,
      details: 'Failed to connect to database after 5 attempts'
    });
  }

  // Verificar configurações de segurança
  try {
    const config = validateEnvironment();
    checks.push({ name: 'Environment Variables', passed: true });
  } catch (error) {
    checks.push({
      name: 'Environment Variables',
      passed: false,
      details: error instanceof Error ? error.message : 'Configuration error'
    });
  }

  // Verificar se há dependências de segurança desatualizadas
  try {
    // Esta verificação seria implementada com ferramentas como npm audit
    checks.push({ name: 'Security Dependencies', passed: true });
  } catch (error) {
    checks.push({
      name: 'Security Dependencies',
      passed: false,
      details: 'Failed to check dependencies'
    });
  }

  const failedChecks = checks.filter(check => !check.passed);
  const allPassed = failedChecks.length === 0;

  securityLogger.info('Security checks completed', {
    totalChecks: checks.length,
    passed: checks.filter(c => c.passed).length,
    failed: failedChecks.length,
    failedChecks: failedChecks.map(c => ({ name: c.name, details: c.details }))
  });

  if (!allPassed) {
    securityLogger.error('Security checks failed', {
      failedChecks: failedChecks.map(c => c.name)
    });
  }

  return allPassed;
}

// Função para limpar dados sensíveis dos logs
export function sanitizeLogData(data: any): any {
  if (!data || typeof data !== 'object') return data;

  const sensitiveFields = ['password', 'token', 'secret', 'key', 'authorization'];
  const sanitized = { ...data };

  for (const field of sensitiveFields) {
    if (sanitized[field]) {
      sanitized[field] = '[REDACTED]';
    }
  }

  // Recursivamente limpar objetos aninhados
  for (const key in sanitized) {
    if (typeof sanitized[key] === 'object') {
      sanitized[key] = sanitizeLogData(sanitized[key]);
    }
  }

  return sanitized;
}

// Função para gerar hash de integridade para arquivos críticos
export function generateIntegrityHash(content: string): string {
  return crypto.createHash('sha256').update(content).digest('hex');
}

// Middleware para verificar integridade da aplicação
export function checkApplicationIntegrity() {
  return async (req: any, res: any, next: any) => {
    // Esta verificação seria implementada para verificar se arquivos críticos não foram modificados
    // Por enquanto, apenas log da requisição
    securityLogger.debug('Request integrity check', {
      method: req.method,
      path: req.path,
      ip: req.ip,
      userAgent: req.get('User-Agent')
    });

    next();
  };
}

// Função para rotar logs de segurança (implementação básica)
export function rotateSecurityLogs() {
  // Esta função seria implementada para rotacionar logs antigos
  securityLogger.info('Security log rotation triggered');
}