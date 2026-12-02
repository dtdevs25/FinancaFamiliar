// Authentication system for email/password login - based on blueprint:javascript_auth_all_persistance
import passport from "passport";
import { Strategy as LocalStrategy } from "passport-local";
import { Express } from "express";
import session from "express-session";
import bcrypt from "bcrypt";
import { randomBytes } from "crypto";
import { storage } from "./storage";
import { User as SelectUser, registerSchema, loginSchema, forgotPasswordSchema, resetPasswordSchema } from "@shared/schema";
import { sendPasswordResetEmail } from "./services/emailService";
import {
  authRateLimit,
  trackLoginAttempts,
  resetLoginAttempts,
  logAuthEvent,
  secureValidators,
  checkValidationResult,
  validateCSRFToken
} from "./security";

declare global {
  namespace Express {
    interface User extends SelectUser { }
  }
}

export async function hashPassword(password: string) {
  return await bcrypt.hash(password, 12);
}

async function comparePasswords(supplied: string, stored: string) {
  return await bcrypt.compare(supplied, stored);
}

export function setupAuth(app: Express) {
  // Gerar secret seguro se não estiver definido
  const sessionSecret = process.env.SESSION_SECRET || (() => {
    const secret = randomBytes(64).toString('hex');
    console.warn('⚠️  SESSION_SECRET não definido. Usando secret temporário:', secret.substring(0, 16) + '...');
    return secret;
  })();

  const isProduction = process.env.NODE_ENV === 'production';

  const sessionSettings: session.SessionOptions = {
    secret: sessionSecret,
    resave: false,
    saveUninitialized: false,
    store: storage.sessionStore,
    name: 'finanfamily.sid', // Nome personalizado para sessão
    cookie: {
      secure: isProduction, // HTTPS apenas em produção
      httpOnly: true,
      maxAge: 8 * 60 * 60 * 1000, // 8 horas (reduzido para maior segurança)
      sameSite: 'lax', // Compatível com callback OAuth (Google Agenda) + proteção CSRF via x-csrf-token
    },
    rolling: true, // Renovar sessão a cada request
  };

  app.set("trust proxy", 1);
  app.use(session(sessionSettings));
  app.use(passport.initialize());
  app.use(passport.session());

  // Configure Passport Local Strategy
  passport.use(
    new LocalStrategy(
      {
        usernameField: "email", // Use email as username
        passwordField: "password",
      },
      async (email, password, done) => {
        try {
          const user = await storage.getUserByEmail(email);
          if (!user || !user.password) {
            return done(null, false, { message: "Email ou senha incorretos" });
          }

          const isValid = await comparePasswords(password, user.password);
          if (!isValid) {
            return done(null, false, { message: "Email ou senha incorretos" });
          }

          // Verificar se conta está verificada
          if (!user.isEmailVerified) {
            return done(null, false, { message: "Por favor, verifique seu email antes de fazer login" });
          }

          return done(null, user);
        } catch (error) {
          return done(error);
        }
      }
    )
  );

  passport.serializeUser((user, done) => done(null, user.id));
  passport.deserializeUser(async (id: string, done) => {
    try {
      const user = await storage.getUser(id);
      if (!user) {
        return done(null, false);
      }
      done(null, user);
    } catch (error) {
      console.error('Error deserializing user:', error);
      done(error);
    }
  });

  // Registration route
  app.post("/api/register",
    authRateLimit,
    ...secureValidators.email,
    ...secureValidators.password,
    ...secureValidators.name,
    checkValidationResult,
    validateCSRFToken,
    async (req, res, next) => {
      try {
        const validatedData = registerSchema.parse(req.body);

        const existingUser = await storage.getUserByEmail(validatedData.email);
        if (existingUser) {
          return res.status(400).json({ message: "Este email já está em uso" });
        }

        const user = await storage.createUser(validatedData);
        const hashedPassword = await hashPassword(validatedData.password);
        await storage.updateUserPassword(String(user.id), hashedPassword);

        // Log registro bem-sucedido
        logAuthEvent('AUTH_SUCCESS', req, user.id, { action: 'register' });

        req.login(user, (err) => {
          if (err) {
            logAuthEvent('AUTH_FAILURE', req, user.id, { action: 'register_login', error: err.message });
            return next(err);
          }

          // Regenerar ID da sessão após registro bem-sucedido (prevenção de fixação de sessão)
          req.session.regenerate((err) => {
            if (err) {
              logAuthEvent('AUTH_FAILURE', req, user.id, {
                action: 'register_session_regeneration',
                error: err.message
              });
              return next(err);
            }

            // Garantir que o usuário está na sessão regenerada
            req.login(user, (err) => {
              if (err) {
                logAuthEvent('AUTH_FAILURE', req, user.id, {
                  action: 'register_session_user_restore',
                  error: err.message
                });
                return next(err);
              }

              logAuthEvent('SESSION_CREATED', req, user.id);

              // Return user without sensitive fields
              const { password, passwordResetToken, passwordResetExpires, ...userWithoutPassword } = user;
              res.status(201).json(userWithoutPassword);
            });
          });
        });
      } catch (error) {
        logAuthEvent('AUTH_FAILURE', req, undefined, { action: 'register', error: error instanceof Error ? error.message : 'Unknown error' });

        if (error instanceof Error) {
          res.status(400).json({ message: error.message });
        } else {
          res.status(400).json({ message: "Dados inválidos para registro" });
        }
      }
    });

  // Login route
  app.post("/api/login",
    authRateLimit,
    validateCSRFToken,
    async (req, res, next) => {
      try {
        const validatedData = loginSchema.parse(req.body);
        const clientIP = req.ip || 'unknown';

        // Verificar tentativas de login
        if (!trackLoginAttempts(clientIP)) {
          logAuthEvent('AUTH_FAILURE', req, undefined, {
            action: 'login',
            reason: 'IP blocked due to too many attempts',
            email: validatedData.email
          });
          return res.status(429).json({
            message: "Muitas tentativas de login. Tente novamente em 15 minutos."
          });
        }

        passport.authenticate("local", (err: any, user: SelectUser, info: any) => {
          if (err) {
            logAuthEvent('AUTH_FAILURE', req, undefined, {
              action: 'login',
              error: err.message,
              email: validatedData.email
            });
            return next(err);
          }

          if (!user) {
            logAuthEvent('AUTH_FAILURE', req, undefined, {
              action: 'login',
              reason: info?.message || 'Invalid credentials',
              email: validatedData.email
            });
            return res.status(401).json({ message: info?.message || "Email ou senha incorretos" });
          }

          req.login(user, (err) => {
            if (err) {
              logAuthEvent('AUTH_FAILURE', req, user.id, {
                action: 'login_session',
                error: err.message
              });
              return next(err);
            }

            // Regenerar ID da sessão após login bem-sucedido (prevenção de fixação de sessão)
            // e aguardar a regeneração completar antes de enviar resposta
            req.session.regenerate((err) => {
              if (err) {
                logAuthEvent('AUTH_FAILURE', req, user.id, {
                  action: 'session_regeneration',
                  error: err.message
                });
                return next(err);
              }

              // Garantir que o usuário está na sessão regenerada
              req.login(user, (err) => {
                if (err) {
                  logAuthEvent('AUTH_FAILURE', req, user.id, {
                    action: 'session_user_restore',
                    error: err.message
                  });
                  return next(err);
                }

                // Reset tentativas de login para este IP
                resetLoginAttempts(clientIP);

                logAuthEvent('AUTH_SUCCESS', req, user.id, { action: 'login' });
                logAuthEvent('SESSION_CREATED', req, user.id);

                // Return user without sensitive fields
                const { password, passwordResetToken, passwordResetExpires, ...userWithoutPassword } = user;
                res.status(200).json(userWithoutPassword);
              });
            });
          });
        })(req, res, next);
      } catch (error) {
        logAuthEvent('AUTH_FAILURE', req, undefined, {
          action: 'login_validation',
          error: error instanceof Error ? error.message : 'Validation failed'
        });
        res.status(400).json({ message: "Dados inválidos para login" });
      }
    });

  // Logout route
  app.post("/api/logout", validateCSRFToken, (req, res, next) => {
    const userId = req.user?.id;

    req.logout((err) => {
      if (err) return next(err);

      // Destruir sessão completamente
      req.session.destroy((err) => {
        if (err) {
          logAuthEvent('AUTH_FAILURE', req, userId, {
            action: 'logout_session_destroy',
            error: err.message
          });
          return next(err);
        }

        logAuthEvent('SESSION_DESTROYED', req, userId, { action: 'logout' });

        // Limpar cookie com os mesmos atributos da sessão
        res.clearCookie('finanfamily.sid', {
          httpOnly: true,
          secure: isProduction,
          sameSite: 'lax',
          path: '/',
        });
        res.sendStatus(200);
      });
    });
  });

  // Get current user route
  app.get("/api/user", (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!req.isAuthenticated()) {
      return res.sendStatus(401);
    }

    // Return user without password or reset tokens
    const { password, passwordResetToken, passwordResetExpires, ...userWithoutPassword } = req.user;
    res.json(userWithoutPassword);
  });

  // Forgot password route
  app.post("/api/forgot-password", authRateLimit, validateCSRFToken, async (req, res) => {
    try {
      const validatedData = forgotPasswordSchema.parse(req.body);

      const user = await storage.getUserByEmail(validatedData.email);
      if (!user) {
        return res.status(404).json({ message: "E-mail não encontrado em nossa base de dados." });
      }

      const resetToken = randomBytes(32).toString("hex");
      const resetExpires = new Date(Date.now() + 60 * 60 * 1000); // 1 hour from now

      await storage.setPasswordResetToken(validatedData.email, resetToken, resetExpires);
      logAuthEvent('PASSWORD_RESET', req, user.id, { action: 'forgot_password_requested' });

      // Send password reset email
      const emailSent = await sendPasswordResetEmail(
        user.email,
        `${user.firstName || ""} ${user.lastName || ""}`.trim() || user.email,
        resetToken
      );

      if (!emailSent) {
        return res.status(500).json({ message: "Não foi possível enviar o e-mail no momento. Verifique as configurações de envio e tente novamente." });
      }

      res.status(200).json({ message: "Link de redefinição enviado para o seu e-mail com sucesso!" });
    } catch (error) {
      res.status(400).json({ message: "Informe um e-mail válido." });
    }
  });

  // Reset password route
  app.post("/api/reset-password", authRateLimit, validateCSRFToken, async (req, res) => {
    try {
      const validatedData = resetPasswordSchema.parse(req.body);

      const user = await storage.getUserByResetToken(validatedData.token);
      if (!user) {
        logAuthEvent('AUTH_FAILURE', req, undefined, { action: 'reset_password', reason: 'Invalid or expired token' });
        return res.status(400).json({ message: "Token inválido ou expirado" });
      }

      const hashedPassword = await hashPassword(validatedData.password);
      await storage.updateUserPassword(String(user.id), hashedPassword);

      // Clear reset token completely
      await storage.setPasswordResetToken(user.email, null, null);
      logAuthEvent('PASSWORD_RESET', req, user.id, { action: 'password_reset_completed' });

      res.status(200).json({ message: "Senha redefinida com sucesso" });
    } catch (error) {
      res.status(400).json({ message: "Dados inválidos para redefinição de senha" });
    }
  });
}

// Middleware to check if user is authenticated
export function isAuthenticated(req: any, res: any, next: any) {
  if (req.isAuthenticated()) {
    return next();
  }
  res.status(401).json({ message: "Acesso negado. Faça login para continuar." });
}

// Helper function to get authenticated user ID
export function getAuthenticatedUserId(req: any): string {
  if (!req.isAuthenticated() || !req.user) {
    throw new Error("User not authenticated");
  }
  return req.user.id;
}