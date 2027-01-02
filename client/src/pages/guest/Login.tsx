// ============================================
// React Hook Form + Zod — same pattern as Signup.tsx:
// zodResolver connects the Zod schema to RHF, so every
// field validates automatically on ontouched/submit.
// ============================================
import { useContext, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AuthContext } from "../../context/auth-context";
import { useHttpClient } from "../../hooks/useHttpClient";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Link } from "react-router-dom";
import { loginSchema, type LoginInfo } from "../../schemas/login";
import Card from "../../components/Card";
import WakeNotice, { WAKE_FAILED_MESSAGE } from "../../components/WakeNotice";
import { useServerWake } from "../../hooks/useServerWake";
import FormField from "../../components/FormField";
import { inputClass } from "../../components/Formfield/inputClass";

const Login = () => {
  const navigate = useNavigate();
  const auth = useContext(AuthContext);
  const { sendRequest } = useHttpClient();
  // Wake the (free-tier) backend while the person types, so submit rarely waits.
  const wake = useServerWake(import.meta.env.VITE_BACKEND_URL + "/health");
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginInfo>({
    resolver: zodResolver(loginSchema),
    mode: "onTouched",
  });

  const onSubmit = async (data: LoginInfo) => {
    setServerError(null);
    if (!(await wake.ensureReady())) {
      setServerError(WAKE_FAILED_MESSAGE);
      return;
    }
    try {
      const responseData = await sendRequest(
        import.meta.env.VITE_BACKEND_URL + "/users/login",
        "POST",
        JSON.stringify(data),
        { "Content-Type": "application/json" },
      );
      auth.login(
        responseData.userId,
        responseData.token,
        undefined,
        responseData.name,
        responseData.image,
      );
      navigate("/relay");
    } catch (err) {
      setServerError(err instanceof Error ? err.message : "Login failed.");
    }
  };

  return (
    <main className="min-h-screen flex items-center justify-center px-4 bg-relay-bg">
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <p className="text-5xl mb-3" aria-hidden="true">💬</p>
          <h1 className="text-3xl font-bold text-relay-ink mb-2">Login</h1>
          <p className="text-relay-ink-subtle text-sm">Welcome back to Relay</p>
        </div>

        <Card>
          <WakeNotice status={wake.status} />
          {serverError && (
            <p role="alert" className="text-relay-danger text-sm text-center mb-4">
              {serverError}
            </p>
          )}
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <FormField label="Email" error={errors.email}>
              <input
                {...register("email")}
                type="email"
                placeholder="john@example.com"
                className={inputClass(!!errors.email)}
                autoComplete="email"
                autoFocus
              />
            </FormField>

            <FormField label="Password" error={errors.password}>
              <input
                {...register("password")}
                type="password"
                placeholder="••••••••"
                className={inputClass(!!errors.password)}
                autoComplete="current-password"
              />
            </FormField>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full bg-relay-accent hover:bg-relay-accent-ink disabled:opacity-50
                         text-white font-bold py-3 rounded-xl transition-colors"
            >
              {isSubmitting
              ? wake.status === "waking"
                ? "Waking up the server…"
                : "Logging in…"
              : "Login →"}
            </button>
          </form>
          <div className="text-center my-4">
            <Link
              to="/forgot-password"
              className="text-relay-accent-text text-sm hover:underline"
            >
              Forgot password?
            </Link>
          </div>
          <p className="text-center text-relay-ink-subtle text-sm mt-6">
            No Account?{" "}
            <Link
              to="/signup"
              className="text-relay-accent-text hover:text-relay-accent-text font-medium"
            >
              Sign up
            </Link>
          </p>
        </Card>
      </div>
    </main>
  );
};

export default Login;
