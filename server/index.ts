import express, { type Request, Response, NextFunction } from "express";
import { registerRoutes } from "./routes";
import { setupVite, serveStatic, log } from "./vite";
import session from "express-session";
import createMemoryStore from "memorystore";
import { setupSecurity, securityLogger } from "./security";
import { validateEnvironment, performSecurityChecks, checkApplicationIntegrity } from "./securityConfig";

const app = express();

app.use(express.json({ limit: '10mb' })); // Limitar tamanho do payload
app.use(express.urlencoded({ extended: false, limit: '10mb' }));

const MemoryStore = createMemoryStore(session);
app.use(session({
  secret: process.env.SESSION_SECRET || 'a-very-secret-key-that-should-be-at-least-32-chars-long',
  resave: false,
  saveUninitialized: false,
  store: new MemoryStore({
    checkPeriod: 86400000 // 24 hours
  }),
  cookie: {
    secure: process.env.NODE_ENV === 'production',
    httpOnly: true,
    maxAge: 1000 * 60 * 60 * 24 // 24 hours
  }
}));

// Configurar verificação de integridade da aplicação
app.use(checkApplicationIntegrity());

app.use((req, res, next) => {
  const start = Date.now();
  const path = req.path;
  let capturedJsonResponse: Record<string, any> | undefined = undefined;

  const originalResJson = res.json;
  res.json = function (bodyJson, ...args) {
    capturedJsonResponse = bodyJson;
    return originalResJson.apply(res, [bodyJson, ...args]);
  };

  res.on("finish", () => {
    const duration = Date.now() - start;
    if (path.startsWith("/api")) {
      let logLine = `${req.method} ${path} ${res.statusCode} in ${duration}ms`;
      if (capturedJsonResponse) {
        logLine += ` :: ${JSON.stringify(capturedJsonResponse)}`;
      }

      if (logLine.length > 80) {
        logLine = logLine.slice(0, 79) + "…";
      }

      log(logLine);
    }
  });

  next();
});

(async () => {
  // Validar configurações de segurança
  try {
    const securityConfig = validateEnvironment();
    securityLogger.info('Security configuration validated successfully');
  } catch (error) {
    securityLogger.error('Security configuration validation failed', { error });
    process.exit(1);
  }

  // Realizar verificações de segurança
  const securityChecksPassed = await performSecurityChecks();
  if (!securityChecksPassed) {
    securityLogger.error('Security checks failed - terminating application');
    process.exit(1);
  }

  // Criar usuário padrão para testes - DESABILITADO TEMPORARIAMENTE
  // const { storage } = await import("./storage");
  // await storage.seedDefaultUser();

  const server = await registerRoutes(app);

  // Sync sequences to prevent duplicate key errors
  try {
    const { storage } = await import("./storage");
    await storage.syncSequences();
  } catch (err) {
    console.error("Failed to sync sequences:", err);
  }

  // Setup Cron Jobs for Calendar Sync
  // Runs at 00:00 and 07:00 every day
  try {
    const cron = await import('node-cron');
    const { calendarSyncService } = await import('./services/calendarSync');

    // 07:00 AM
    cron.schedule('0 7 * * *', () => {
      console.log('Running scheduled calendar sync (07:00)');
      calendarSyncService.syncAllUsers();
    });

    // 00:00 Midnight
    cron.schedule('0 0 * * *', () => {
      console.log('Running scheduled calendar sync (00:00)');
      calendarSyncService.syncAllUsers();
    });

    console.log('Calendar sync cron jobs scheduled (00:00, 07:00)');
  } catch (e) {
    console.error('Failed to setup cron jobs:', e);
  }

  app.use((err: any, req: Request, res: Response, _next: NextFunction) => {
    const status = err.status || err.statusCode || 500;
    const message = err.message || "Internal Server Error";

    // Log erro de segurança
    securityLogger.error('Server Error', {
      error: message,
      status,
      ip: req.ip,
      path: req.path,
      method: req.method,
      userAgent: req.get('User-Agent'),
      stack: err.stack
    });

    // Não expor detalhes internos em produção
    const safeMessage = status === 500 ? "Erro interno do servidor" : message;
    res.status(status).json({ message: safeMessage });
  });

  // importantly only setup vite in development and after
  // setting up all the other routes so the catch-all route
  // doesn't interfere with the other routes
  if (app.get("env") === "development") {
    await setupVite(app, server);
  } else {
    serveStatic(app);
  }

  // ALWAYS serve the app on the port specified in the environment variable PORT
  // Other ports are firewalled. Default to 5000 if not specified.
  // this serves both the API and the client.
  // It is the only port that is not firewalled.
  const port = parseInt(process.env.PORT || '80', 10);
  server.listen({
    port,
    host: "0.0.0.0",
    reusePort: true,
  }, () => {
    log(`serving on port ${port}`);
  });
})();
