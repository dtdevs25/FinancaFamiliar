import express, { type Request, Response, NextFunction } from "express";
import { registerRoutes } from "./routes";
import { setupVite, serveStatic, log } from "./vite";
import { setupPreAuthSecurity, sanitizeInput, securityLogger } from "./security";
import { validateEnvironment, performSecurityChecks, checkApplicationIntegrity } from "./securityConfig";

const app = express();

// Trust reverse proxy (CapRover / Nginx / Replit) before rate limiting and secure cookies
app.set("trust proxy", 1);

// Segurança pré-autenticação (Helmet, headers, rate limit) aplicada a TODAS as rotas, incluindo /api/login
setupPreAuthSecurity(app);

app.use("/api/webhooks/whatsapp-command", express.json({ limit: '15mb' })); // Permite áudios, fotos e PDFs em base64 do WhatsApp
app.use(express.json({ limit: '1mb' })); // Limitar tamanho do payload
app.use(express.urlencoded({ extended: false, limit: '1mb' }));
app.use(sanitizeInput); // Sanitizar entradas de todas as rotas (preservando campos de senha)

// Configurar verificação de integridade da aplicação
app.use(checkApplicationIntegrity());

app.use((req, res, next) => {
  const start = Date.now();
  const path = req.path;

  res.on("finish", () => {
    const duration = Date.now() - start;
    if (path.startsWith("/api")) {
      // Não logar corpo de respostas da API para evitar vazamento de dados sensíveis
      log(`${req.method} ${path} ${res.statusCode} in ${duration}ms`);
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

    // Lembretes de contas via WhatsApp (n8n) às 09:00 horário de Brasília (horário comercial)
    const { whatsappReminderService } = await import('./services/whatsappReminderService');
    if (whatsappReminderService.isConfigured()) {
      cron.schedule(
        '0 9 * * *',
        () => {
          console.log('Running scheduled WhatsApp bill reminders (09:00 BRT)');
          whatsappReminderService
            .sendUpcomingBillReminders()
            .then((result) => console.log('[WhatsApp n8n] Resultado:', result))
            .catch((err) => console.error('[WhatsApp n8n] Erro no cron:', err));
        },
        { timezone: 'America/Sao_Paulo' }
      );
      console.log('WhatsApp bill reminder cron scheduled (09:00 America/Sao_Paulo)');
    }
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
