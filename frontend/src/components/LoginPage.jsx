import { useState } from "react";
import { motion } from "framer-motion";
import { ArrowRight, Eye, EyeOff, Lock, ShieldCheck, User } from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "@/lib/auth";

export default function LoginPage() {
  const { signIn, verifyPin } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  // Either an email address or a username — the API accepts both.
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");

  // Second step, for accounts with a PIN set. Until this clears there is no
  // token — the password alone does not sign you in.
  const [pinToken, setPinToken] = useState(null);
  const [pin, setPin] = useState("");

  // Where the user was headed before being bounced to the login screen.
  const destination = location.state?.from ?? "/";

  const describe = (caught, fallback) => {
    if (caught.status === 429)
      return "Too many attempts. Please wait a minute and try again.";
    if (caught.status === 0)
      return "Network error. Please check if the backend server is running.";
    return caught.message || fallback;
  };

  const handleLogin = async (event) => {
    event.preventDefault();
    setIsLoading(true);
    setError("");

    try {
      const result = await signIn(identifier, password);

      if (result.requiresPin) {
        setPinToken(result.pinToken);
        setPin("");
        return;
      }

      // Navigate explicitly, so signing in always lands on a real screen.
      navigate(destination, { replace: true });
    } catch (caught) {
      setError(describe(caught, "Login failed"));
    } finally {
      setIsLoading(false);
    }
  };

  const handlePin = async (event) => {
    event.preventDefault();
    setIsLoading(true);
    setError("");

    try {
      await verifyPin(pinToken, pin);
      navigate(destination, { replace: true });
    } catch (caught) {
      // 410 means the challenge is gone — expired, used, or too many wrong
      // tries. The password step has to be done again.
      if (caught.status === 410 || caught.status === 429) {
        setPinToken(null);
        setPassword("");
        setPin("");
        setError(
          caught.message ||
            "That sign-in attempt expired. Please enter your password again.",
        );
      } else {
        setPin("");
        setError(describe(caught, "Incorrect PIN"));
      }
    } finally {
      setIsLoading(false);
    }
  };

  const cancelPin = () => {
    setPinToken(null);
    setPin("");
    setPassword("");
    setError("");
  };

  return (
    <div className="relative flex min-h-screen w-full items-center justify-center overflow-hidden bg-gray-50/50 font-mono">
      {/* --- Ambient Background Effects --- */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute -inset-10 opacity-40">
          <div className="absolute left-1/4 top-1/4 h-96 w-96 animate-pulse rounded-full bg-indigo-900/10 mix-blend-multiply blur-3xl" />
          <div
            className="absolute right-1/4 top-1/3 h-96 w-96 animate-pulse rounded-full bg-indigo-700/10 mix-blend-multiply blur-3xl"
            style={{ animationDelay: "2s" }}
          />
          <div
            className="absolute bottom-1/4 left-1/2 h-96 w-96 animate-pulse rounded-full bg-slate-800/10 mix-blend-multiply blur-3xl"
            style={{ animationDelay: "4s" }}
          />
        </div>

        {/* Floating particles */}
        <div className="floating-element absolute left-10 top-10 h-4 w-4 rounded-full bg-indigo-900/10" />
        <div className="floating-element absolute bottom-20 right-20 h-6 w-6 rounded-full bg-indigo-700/10" />
        <div className="floating-element absolute right-10 top-1/2 h-3 w-3 rounded-full bg-slate-800/10" />
      </div>

      {/* --- Centered Login Card --- */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.8 }}
        className="relative z-10 w-full max-w-md px-4"
      >
        <div className="snake-border-card rounded-3xl bg-white/80 shadow-2xl backdrop-blur-xl">
          {/* Snake line elements for the animated border */}
          <div className="snake-line" />
          <div className="snake-line" />
          <div className="snake-line" />
          <div className="snake-line" />

          {/* Motion lines inside the card */}
          <div className="motion-lines opacity-50">
            <div className="motion-line" />
            <div className="motion-line" />
            <div className="motion-line" />
          </div>

          <div className="enhanced-card-content p-8 md:p-10">
            {/* Logo */}
            <motion.div
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ delay: 0.2, duration: 0.5 }}
              className="mb-8 text-center"
            >
              <div className="relative mb-6 inline-block">
                <div className="absolute inset-0 scale-110 transform rounded-full bg-primary/20 blur-xl" />
                <span className="relative grid h-14 w-14 place-items-center rounded-2xl bg-primary text-lg font-bold text-primary-foreground shadow-lg shadow-primary/30">
                  JL
                </span>
              </div>
              <h1 className="mb-2 text-2xl font-bold tracking-tight text-gray-900">
                Payroll System
              </h1>
              <p className="text-sm text-gray-500">Job Link Provider</p>
            </motion.div>

            {/* Error */}
            {error && (
              <motion.div
                initial={{ opacity: 0, y: -10 }}
                animate={{ opacity: 1, y: 0 }}
                role="alert"
                className="mb-6 flex items-center gap-3 rounded-xl border border-red-100 bg-red-50 p-4"
              >
                <div className="h-2 w-2 shrink-0 rounded-full bg-red-500" />
                <p className="text-sm font-medium text-red-600">{error}</p>
              </motion.div>
            )}

            {/* --- Step 2: PIN --------------------------------------- */}
            {pinToken ? (
              <motion.form
                initial={{ opacity: 0, x: 16 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.3 }}
                onSubmit={handlePin}
                className="space-y-6"
              >
                <div className="text-center">
                  <span className="mx-auto mb-3 grid h-11 w-11 place-items-center rounded-full bg-accent-soft">
                    <ShieldCheck className="h-5 w-5 text-accent-foreground" />
                  </span>
                  <p className="text-sm font-semibold text-gray-900">
                    Enter your PIN
                  </p>
                  <p className="mt-1 text-xs text-gray-500">
                    Your account is protected with a 6-digit PIN.
                  </p>
                </div>

                <div className="space-y-2">
                  <label
                    htmlFor="pin"
                    className="ml-1 text-xs font-bold uppercase tracking-wider text-gray-500"
                  >
                    6-digit PIN
                  </label>
                  <input
                    id="pin"
                    type="password"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    autoFocus
                    required
                    maxLength={6}
                    value={pin}
                    onChange={(event) =>
                      setPin(event.target.value.replace(/\D/g, "").slice(0, 6))
                    }
                    placeholder="••••••"
                    className="enhanced-input h-14 w-full rounded-xl text-center text-2xl tracking-[0.6em] text-gray-900 placeholder-gray-300"
                  />
                </div>

                <button
                  type="submit"
                  disabled={isLoading || pin.length !== 6}
                  className="enhanced-button h-12 w-full rounded-xl font-bold text-white disabled:cursor-not-allowed disabled:opacity-70"
                >
                  {isLoading ? (
                    <span className="flex items-center justify-center space-x-2">
                      <span className="h-5 w-5 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                      <span>Verifying...</span>
                    </span>
                  ) : (
                    <span className="flex items-center justify-center space-x-2">
                      <span>Unlock</span>
                      <ArrowRight className="h-4 w-4" />
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={cancelPin}
                  className="w-full text-center text-sm font-medium text-gray-500 transition-colors hover:text-gray-800"
                >
                  Use a different account
                </button>
              </motion.form>
            ) : (
              /* --- Step 1: password ---------------------------------- */
              <motion.form
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.4, duration: 0.5 }}
                onSubmit={handleLogin}
                className="space-y-6"
              >
                <div className="space-y-2">
                  <label
                    htmlFor="identifier"
                    className="ml-1 text-xs font-bold uppercase tracking-wider text-gray-500"
                  >
                    Email or username
                  </label>
                  <div className="group relative">
                    <User className="absolute left-4 top-1/2 z-10 h-5 w-5 -translate-y-1/2 transform text-gray-400 transition-colors group-focus-within:text-primary" />
                    <input
                      id="identifier"
                      type="text"
                      autoComplete="username"
                      required
                      value={identifier}
                      onChange={(event) => setIdentifier(event.target.value)}
                      placeholder="name@company.com or username"
                      className="enhanced-input h-12 w-full rounded-xl pl-12 pr-4 text-gray-900 placeholder-gray-400"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex items-baseline justify-between">
                    <label
                      htmlFor="password"
                      className="ml-1 text-xs font-bold uppercase tracking-wider text-gray-500"
                    >
                      Password
                    </label>
                    <Link
                      to="/forgot-password"
                      className="text-xs font-medium text-accent transition-opacity hover:opacity-80"
                    >
                      Forgot password?
                    </Link>
                  </div>
                  <div className="group relative">
                    <Lock className="absolute left-4 top-1/2 z-10 h-5 w-5 -translate-y-1/2 transform text-gray-400 transition-colors group-focus-within:text-primary" />
                    <input
                      id="password"
                      type={showPassword ? "text" : "password"}
                      autoComplete="current-password"
                      required
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      placeholder="••••••••"
                      className="enhanced-input h-12 w-full rounded-xl pl-12 pr-12 text-gray-900 placeholder-gray-400"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((previous) => !previous)}
                      aria-label={
                        showPassword ? "Hide password" : "Show password"
                      }
                      className="absolute right-4 top-1/2 z-10 -translate-y-1/2 transform text-gray-400 transition-colors hover:text-primary"
                    >
                      {showPassword ? (
                        <EyeOff className="h-5 w-5" />
                      ) : (
                        <Eye className="h-5 w-5" />
                      )}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isLoading}
                  className="enhanced-button h-12 w-full rounded-xl font-bold text-white disabled:cursor-not-allowed disabled:opacity-70"
                >
                  {isLoading ? (
                    <span className="flex items-center justify-center space-x-2">
                      <span className="h-5 w-5 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                      <span>Signing in...</span>
                    </span>
                  ) : (
                    <span className="flex items-center justify-center space-x-2">
                      <span>Sign In</span>
                      <ArrowRight className="h-4 w-4" />
                    </span>
                  )}
                </button>
              </motion.form>
            )}

            {/* Footer */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.6, duration: 0.5 }}
              className="mt-8 text-center"
            >
              <p className="text-xs text-gray-400">
                © {new Date().getFullYear()} Payroll System. All rights
                reserved.
              </p>
            </motion.div>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
