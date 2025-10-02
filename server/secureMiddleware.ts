import { Request, Response, NextFunction } from "express";
import { param, validationResult } from "express-validator";
import { getAuthenticatedUserId } from "./auth";
import { logAuthEvent, securityLogger } from "./security";

// Middleware para validar IDs de usuário
export const validateUserId = [
  param('userId').isUUID().withMessage('ID de usuário inválido'),
  (req: Request, res: Response, next: NextFunction) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      securityLogger.warn('Invalid user ID validation', {
        ip: req.ip,
        path: req.path,
        errors: errors.array()
      });
      return res.status(400).json({ message: "ID de usuário inválido" });
    }
    next();
  }
];

// Middleware para validar propriedade do recurso
export const validateResourceOwnership = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const authenticatedUserId = getAuthenticatedUserId(req);
    const requestedUserId = req.params.userId;
    
    if (authenticatedUserId !== requestedUserId) {
      logAuthEvent('SUSPICIOUS_ACTIVITY', req, authenticatedUserId, {
        reason: 'Attempted to access another user\'s resources',
        requestedUserId,
        endpoint: req.path
      });
      return res.status(403).json({ message: "Acesso negado aos recursos de outro usuário" });
    }
    
    next();
  } catch (error) {
    return res.status(401).json({ message: "Usuário não autenticado" });
  }
};

// Middleware para log de acesso a dados sensíveis
export const logDataAccess = (dataTypes: string[], action: string) => {
  return (req: Request, res: Response, next: NextFunction) => {
    try {
      const userId = getAuthenticatedUserId(req);
      logAuthEvent('DATA_ACCESS', req, userId, { 
        action,
        dataTypes,
        endpoint: req.path
      });
    } catch (error) {
      // Log sem userId se não autenticado
      securityLogger.info('Data access attempt', {
        ip: req.ip,
        action,
        dataTypes,
        endpoint: req.path,
        authenticated: false
      });
    }
    next();
  };
};

// Middleware para validar formato de dados financeiros
export const validateFinancialData = (req: Request, res: Response, next: NextFunction) => {
  if (req.body.amount) {
    const amount = parseFloat(req.body.amount);
    if (isNaN(amount) || amount < 0 || amount > 999999.99) {
      return res.status(400).json({ 
        message: "Valor deve ser um número válido entre 0 e 999.999,99" 
      });
    }
    req.body.amount = amount.toFixed(2);
  }
  
  if (req.body.dueDay) {
    const dueDay = parseInt(req.body.dueDay);
    if (isNaN(dueDay) || dueDay < 1 || dueDay > 31) {
      return res.status(400).json({ 
        message: "Dia de vencimento deve ser entre 1 e 31" 
      });
    }
  }
  
  next();
};

// Middleware para sanitizar texto de entrada
export const sanitizeTextFields = (req: Request, res: Response, next: NextFunction) => {
  const sanitizeString = (str: string): string => {
    if (typeof str !== 'string') return str;
    
    return str
      .trim()
      .replace(/[<>]/g, '') // Remove < e >
      .substring(0, 255); // Limitar tamanho
  };
  
  if (req.body) {
    ['name', 'description', 'title', 'message', 'source'].forEach(field => {
      if (req.body[field]) {
        req.body[field] = sanitizeString(req.body[field]);
      }
    });
  }
  
  next();
};

// Middleware para validar parâmetros de ID
export const validateObjectId = (paramName: string) => [
  param(paramName).isUUID().withMessage(`${paramName} inválido`),
  (req: Request, res: Response, next: NextFunction) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      securityLogger.warn(`Invalid ${paramName} validation`, {
        ip: req.ip,
        path: req.path,
        paramName,
        value: req.params[paramName]
      });
      return res.status(400).json({ message: `${paramName} inválido` });
    }
    next();
  }
];

// Middleware para limitar tamanho de uploads/dados
export const limitDataSize = (maxSizeKB: number) => {
  return (req: Request, res: Response, next: NextFunction) => {
    const contentLength = parseInt(req.get('content-length') || '0');
    const maxSizeBytes = maxSizeKB * 1024;
    
    if (contentLength > maxSizeBytes) {
      securityLogger.warn('Request size limit exceeded', {
        ip: req.ip,
        path: req.path,
        contentLength,
        maxAllowed: maxSizeBytes
      });
      return res.status(413).json({ 
        message: `Dados muito grandes. Máximo permitido: ${maxSizeKB}KB` 
      });
    }
    
    next();
  };
};

// Middleware para verificar se o usuário tem permissão para operações específicas
export const requirePermission = (permission: string) => {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const userId = getAuthenticatedUserId(req);
      
      // Para esta aplicação, todos os usuários autenticados têm todas as permissões
      // Em uma aplicação mais complexa, você verificaria permissões específicas aqui
      
      logAuthEvent('DATA_ACCESS', req, userId, {
        action: 'permission_check',
        permission,
        granted: true
      });
      
      next();
    } catch (error) {
      logAuthEvent('SUSPICIOUS_ACTIVITY', req, undefined, {
        reason: 'Permission check failed - not authenticated',
        permission,
        endpoint: req.path
      });
      return res.status(401).json({ message: "Autenticação necessária" });
    }
  };
};