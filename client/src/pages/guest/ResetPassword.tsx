import { useState } from "react";
import { Link, useParams, useNavigate } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useHttpClient } from "../../hooks/useHttpClient";
import { resetPasswordSchema, type ResetPasswordInfo } from "../../schemas/resetPassword";
import Card from "../../components/Card";
import FormField from "../../components/FormField";
import { inputClass } from "../../components/Formfield/inputClass";

const ResetPassword = () => {
  const { token } = useParams<{ token: string }>();
  const navigate = useNavigate();
  const { sendRequest } = useHttpClient();
  const [serverError, setServerError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ResetPasswordInfo>({
    resolver: zodResolver(resetPasswordSchema),
    mode: "onTouched",
  });

  const onSubmit = async (data: ResetPasswordInfo) => {
    setServerError(null);
    try {
      await sendRequest(
        import.meta.env.VITE_BACKEND_URL + "/users/reset-password",
        "POST",
        JSON.stringify({ token, password: data.password }),
        { "Content-Type": "application/json" },
      );
      setSubmitted(true);
    } catch (err) {
      setServerError(err instanceof Error ? err.message : "Something went wrong.");
    }
  };

  return (
    <main className="min-h-screen flex items-center justify-center px-4 bg-relay-bg">
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <p className="text-5xl mb-3" aria-hidden="true">💬</p>
          <h1 className="text-3xl font-bold text-relay-ink mb-2">Reset password</h1>
          <p className="text-relay-ink-subtle text-sm">Choose a new password for your account</p>
        </div>

        <Card>
          {submitted ? (
            <div className="text-center py-2 space-y-4">
              <p className="text-relay-online text-sm">
                Your password has been reset successfully.
              </p>
              <button
                onClick={() => navigate("/")}
                className="w-full bg-relay-accent hover:bg-relay-accent-ink text-white
                           font-bold py-3 rounded-xl transition-colors"
              >
                Go to Login →
              </button>
            </div>
          ) : (
            <>
              {serverError && (
                <p role="alert" className="text-relay-danger text-sm text-center mb-4">
                  {serverError}
                </p>
              )}
              <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
                <FormField
                  label="New password"
                  error={errors.password}
                  hint="8+ characters, with an uppercase letter, a number, and a special character"
                >
                  <input
                    {...register("password")}
                    type="password"
                    placeholder="••••••••"
                    className={inputClass(!!errors.password)}
                    autoComplete="new-password"
                    autoFocus
                  />
                </FormField>

                <FormField label="Confirm new password" error={errors.confirmPassword}>
                  <input
                    {...register("confirmPassword")}
                    type="password"
                    placeholder="••••••••"
                    className={inputClass(!!errors.confirmPassword)}
                    autoComplete="new-password"
                  />
                </FormField>

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full bg-relay-accent hover:bg-relay-accent-ink disabled:opacity-50
                             text-white font-bold py-3 rounded-xl transition-colors"
                >
                  {isSubmitting ? "Resetting…" : "Reset password →"}
                </button>
              </form>
            </>
          )}

          <p className="text-center text-relay-ink-subtle text-sm mt-6">
            <Link to="/" className="text-relay-accent-text hover:text-relay-accent-text font-medium">
              Back to Login
            </Link>
          </p>
        </Card>
      </div>
    </main>
  );
};

export default ResetPassword;
