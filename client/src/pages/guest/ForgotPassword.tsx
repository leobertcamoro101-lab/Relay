import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useHttpClient } from "../../hooks/useHttpClient";
import { forgotPasswordSchema, type ForgotPasswordInfo } from "../../schemas/forgotPassword";
import Card from "../../components/Card";
import FormField from "../../components/FormField";
import { inputClass } from "../../components/Formfield/inputClass";

const ForgotPassword = () => {
  const { sendRequest } = useHttpClient();
  const [serverError, setServerError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ForgotPasswordInfo>({
    resolver: zodResolver(forgotPasswordSchema),
    mode: "onTouched",
  });

  const onSubmit = async (data: ForgotPasswordInfo) => {
    setServerError(null);
    try {
      await sendRequest(
        import.meta.env.VITE_BACKEND_URL + "/users/forgot-password",
        "POST",
        JSON.stringify(data),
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
          <h1 className="text-3xl font-bold text-relay-ink mb-2">Forgot password</h1>
          <p className="text-relay-ink-subtle text-sm">
            Enter your email and we'll send you a reset link
          </p>
        </div>
        <Link
        to="/"
        className="inline-flex items-center gap-1 text-relay-ink-subtle hover:text-relay-ink text-sm mb-4"
      >
        <ArrowLeft size={16} /> Back
      </Link>
        <Card>
          {submitted ? (
            <div className="text-center py-2">
              <p className="text-relay-online text-sm">
                If that email exists, a reset link has been sent. Check your inbox.
              </p>
            </div>
          ) : (
            <>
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

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full bg-relay-accent hover:bg-relay-accent-ink disabled:opacity-50
                             text-white font-bold py-3 rounded-xl transition-colors"
                >
                  {isSubmitting ? "Sending…" : "Send reset link →"}
                </button>
              </form>
            </>
          )}

          <p className="text-center text-relay-ink-subtle text-sm mt-6">
            Remembered your password?{" "}
            <Link to="/" className="text-relay-accent-text hover:text-relay-accent-text font-medium">
              Login
            </Link>
          </p>
        </Card>
      </div>
    </main>
  );
};

export default ForgotPassword;
