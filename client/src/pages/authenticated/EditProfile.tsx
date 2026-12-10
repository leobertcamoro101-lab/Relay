import { useContext, useEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useNavigate } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { AuthContext } from "../../context/auth-context";
import { useHttpClient } from "../../hooks/useHttpClient";
import { editProfileSchema, type EditProfileInfo } from "../../schemas/editProfile";
import FormField from "../../components/FormField";
import { inputClass } from "../../components/Formfield/inputClass";
import Card from "../../components/Card";
import Avatar from "../../components/Avatar";
import LoadingSpinner from "../../components/LoadingSpinner";

const EditProfile = () => {
  const navigate = useNavigate();
  const auth = useContext(AuthContext);
  const { isLoading, error, sendRequest } = useHttpClient();
  const [serverError, setServerError] = useState<string | null>(null);
  const [currentImage, setCurrentImage] = useState<string | undefined>(undefined);
  // The email as saved on the server. Changing it needs the current password,
  // so the password field only appears once the email differs from this.
  const [savedEmail, setSavedEmail] = useState<string | null>(null);
  const [currentPassword, setCurrentPassword] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  const {
    register,
    handleSubmit,
    reset,
    watch,
    formState: { errors },
  } = useForm<EditProfileInfo>({ resolver: zodResolver(editProfileSchema) });

  const emailChanged = savedEmail !== null && (watch("email") ?? "").trim() !== savedEmail;

  // Pre-fill the form with the current profile
  useEffect(() => {
    const fetchProfile = async () => {
      try {
        const responseData = await sendRequest(
          `${import.meta.env.VITE_BACKEND_URL}/users/${auth.userId}`,
          "GET",
          null,
          { Authorization: `Bearer ${auth.token}` }
        );
        reset({
          firstName: responseData.user.firstName,
          lastName: responseData.user.lastName,
          birthday: responseData.user.birthday.slice(0, 10), // ISO string → YYYY-MM-DD for the date input
          gender: responseData.user.gender,
          email: responseData.user.email,
        });
        setCurrentImage(responseData.user.image);
        setSavedEmail(responseData.user.email);
      } catch {
        // error already captured by useHttpClient's error state
      }
    };
    if (auth.userId && auth.token) fetchProfile();
  }, [auth.userId, auth.token, sendRequest, reset]);

  const onSubmit = async (data: EditProfileInfo) => {
    setServerError(null);

    if (emailChanged && !currentPassword) {
      setServerError("Enter your current password to change your email.");
      return;
    }

    const formData = new FormData();
    formData.append("firstName", data.firstName);
    formData.append("lastName", data.lastName);
    formData.append("birthday", data.birthday);
    formData.append("gender", data.gender);
    formData.append("email", data.email);
    if (emailChanged) formData.append("currentPassword", currentPassword);

    const file = fileInputRef.current?.files?.[0];
    if (file) formData.append("image", file);

    try {
      const responseData = await sendRequest(
        `${import.meta.env.VITE_BACKEND_URL}/users/${auth.userId}`,
        "PATCH",
        formData,
        { Authorization: `Bearer ${auth.token}` } // no Content-Type — see note below
      );
      auth.updateUserInfo(responseData.user.name, responseData.user.image);
      navigate("/profile");
    } catch (err) {
      setServerError(err instanceof Error ? err.message : "Update failed.");
    }
  };

  if (isLoading && !currentImage)
    return (
      <div className="h-screen flex items-center justify-center bg-relay-bg">
        {" "}
        <LoadingSpinner />{" "}
      </div>
    );

  return (
    <main className="min-h-screen flex items-center justify-center px-4 bg-relay-bg pb-4">
      <div className="w-full max-w-md">
        <button
          onClick={() => navigate("/profile")}
          className="inline-flex items-center gap-1 text-relay-ink-subtle hover:text-relay-ink text-sm mb-2 transition-colors"
        >
          <ArrowLeft size={16} /> Back
        </button>
        <Card>
          {(serverError || error) && (
            <p role="alert" className="text-relay-danger text-sm text-center mb-4">
              {serverError ?? error}
            </p>
          )}
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <div className="flex flex-col items-center gap-2">
              <Avatar image={auth.image ?? undefined} alt="Profile" name={auth.name ?? undefined} width="96px" />
              <input
                ref={fileInputRef}
                id="profile-image-upload"
                type="file"
                accept="image/png, image/jpeg"
                className="hidden"
              />
              <label
                htmlFor="profile-image-upload"
                className="text-xs text-relay-ink-muted bg-relay-surface hover:bg-relay-hover border border-relay-border rounded-lg px-3 py-1.5 cursor-pointer transition-colors"
              >
                Upload Photo
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <FormField label="First Name" error={errors.firstName}>
                <input
                  {...register("firstName")}
                  className={inputClass(!!errors.firstName)}
                  autoComplete="given-name"
                />
              </FormField>
              <FormField label="Last Name" error={errors.lastName}>
                <input
                  {...register("lastName")}
                  className={inputClass(!!errors.lastName)}
                  autoComplete="family-name"
                />
              </FormField>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <FormField label="Birthday" error={errors.birthday}>
                <input
                  {...register("birthday")}
                  type="date"
                  className={inputClass(!!errors.birthday)}
                  autoComplete="bday"
                />
              </FormField>
              <FormField label="Gender" error={errors.gender}>
                <select
                  {...register("gender")}
                  className={inputClass(!!errors.gender)}
                >
                  <option value="female">Female</option>
                  <option value="male">Male</option>
                  <option value="custom">Custom</option>
                </select>
              </FormField>
            </div>

            <FormField label="Email" error={errors.email}>
              <input
                {...register("email")}
                type="email"
                className={inputClass(!!errors.email)}
                autoComplete="email"
              />
            </FormField>

            {emailChanged && (
              <FormField label="Current password" hint="Needed to change your email address.">
                <input
                  name="currentPassword"
                  type="password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className={inputClass(false)}
                  autoComplete="current-password"
                />
              </FormField>
            )}

            <button
              type="submit"
              disabled={isLoading}
              className="w-full bg-relay-accent hover:bg-relay-accent-ink disabled:opacity-50 text-white font-bold py-3 rounded-xl transition-colors"
            >
              {isLoading ? "Saving…" : "Save Changes"}
            </button>
          </form>
        </Card>
      </div>
    </main>
  );
};

export default EditProfile;