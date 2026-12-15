"use client";

import { useActionState, useCallback, useEffect, useRef, useState } from "react";
import { LockKeyhole } from "lucide-react";
import { loginAction, registerAction } from "@/features/auth/actions";
import { AUTH_ACTION_IDLE_STATE } from "@/features/auth/auth-types";
import { FieldError, FormMessage, inputClassName } from "@/features/auth/components/form-message";
import { PasswordInput } from "@/features/auth/components/password-input";
import { SubmitButton } from "@/features/auth/components/submit-button";
import { Button } from "@/components/ui/button";
import { useT } from "@/i18n/locale-provider";
import { cn } from "@/lib/utils";
import { sendTwaRegistrationEvent } from "@/lib/twa-analytics";
import { MobileAuthBackButton } from "@/features/auth/components/mobile-auth-back-button";

interface MobileEmailAuthFormProps {
  authType: "login" | "register";
  nextPath?: string;
  onToggleAuthType: () => void;
  onBack: () => void;
  onForgotPassword?: () => void;
}

export function MobileEmailAuthForm({
  authType,
  nextPath = "/?mobileTutorial=1",
  onToggleAuthType,
  onBack,
  onForgotPassword,
}: MobileEmailAuthFormProps) {
  const t = useT();
  const isRegister = authType === "register";
  const mobileGatewayInputClassName = cn(inputClassName, "bg-background-muted");
  const formRef = useRef<HTMLFormElement | null>(null);
  const [registerFormReady, setRegisterFormReady] = useState(false);
  const [state, formAction] = useActionState(
    isRegister ? registerAction : loginAction,
    AUTH_ACTION_IDLE_STATE,
  );
  const registrationTrackedRef = useRef(false);
  const registerSubmitLocked = isRegister && !registerFormReady;

  useEffect(() => {
    if (!isRegister || state.status !== "success" || registrationTrackedRef.current) return;
    registrationTrackedRef.current = true;
    sendTwaRegistrationEvent("email");
  }, [isRegister, state.status]);

  const updateRegisterFormReady = useCallback(() => {
    if (!isRegister) {
      setRegisterFormReady(true);
      return;
    }

    const form = formRef.current;
    if (!form) {
      setRegisterFormReady(false);
      return;
    }

    const formData = new FormData(form);
    const password = formData.get("password");
    const passwordReady = typeof password === "string" && password.length >= 6;

    setRegisterFormReady(form.checkValidity() && passwordReady);
  }, [isRegister]);

  useEffect(() => {
    updateRegisterFormReady();
  }, [updateRegisterFormReady]);

  return (
    <form
      ref={formRef}
      action={formAction}
      data-vite-offline-message="auth"
      className="flex w-full flex-col"
      onInput={updateRegisterFormReady}
      onChange={updateRegisterFormReady}
    >
      <input
        type="hidden"
        name="next"
        value={nextPath}
      />

      <MobileAuthBackButton onClick={onBack} />

      <h2 data-gateway-flow-item data-gateway-flow-order="0" className="font-display text-2xl font-semibold text-foreground">
        {isRegister ? t("auth.register.title") : t("auth.login.title")}
      </h2>

      <div data-gateway-flow-item data-gateway-flow-order="1" className="mt-6 flex flex-col gap-4">
        <FormMessage state={state} />

        {isRegister ? (
          <label className="block">
            <span className="text-sm font-semibold text-foreground">{t("common.displayName")}</span>
            <input
              className={mobileGatewayInputClassName}
              name="displayName"
              type="text"
              maxLength={80}
              autoComplete="name"
            />
            <FieldError message={state.fieldErrors?.displayName?.[0]} />
          </label>
        ) : null}

        <label className="block">
          <span className="text-sm font-semibold text-foreground">{t("common.email")}</span>
          <input
            className={mobileGatewayInputClassName}
            name="email"
            type="email"
            autoComplete={isRegister ? "email" : "email"}
            required
          />
          <FieldError message={state.fieldErrors?.email?.[0]} />
        </label>

        <label className="block">
          <span className="text-sm font-semibold text-foreground">{t("common.password")}</span>
          <PasswordInput
            className="bg-background-muted"
            name="password"
            autoComplete={isRegister ? "new-password" : "current-password"}
            minLength={isRegister ? 6 : undefined}
            required
          />
          <FieldError message={state.fieldErrors?.password?.[0]} />
        </label>

        {isRegister ? (
          <>
            <label className="flex items-start gap-3">
              <input
                type="checkbox"
                name="consent"
                value="on"
                required
                className="mt-1 size-4 rounded border-border text-foreground focus:ring-foreground"
              />
              <span className="text-sm leading-6 text-foreground-secondary">
                {t("register.consentPrefix")}
                <a href="/terms" className="font-semibold text-foreground underline hover:no-underline">
                  {t("register.consentTerms")}
                </a>
                {t("register.consentAnd")}
                <a href="/privacy" className="font-semibold text-foreground underline hover:no-underline">
                  {t("register.consentPrivacy")}
                </a>
                {t("register.consentSuffix")}
              </span>
            </label>
            <FieldError message={state.fieldErrors?.consent?.[0]} />
          </>
        ) : null}

        <SubmitButton
          disabled={registerSubmitLocked}
          data-vite-offline-message="auth"
          className={cn(
            "mt-2 h-14 w-full text-base font-bold",
            !isRegister && "bg-white text-black hover:bg-white/90",
            registerSubmitLocked &&
              "border border-border bg-background-muted text-foreground-muted shadow-none",
          )}
          pendingLabel={isRegister ? t("auth.register.pending") : t("auth.login.pending")}
        >
          {registerSubmitLocked ? <LockKeyhole className="size-4" aria-hidden="true" /> : null}
          {isRegister ? t("auth.register.title") : t("auth.login.title")}
        </SubmitButton>

        {!isRegister && onForgotPassword ? (
          <button
            type="button"
            onClick={onForgotPassword}
            className="self-center text-sm font-semibold text-foreground-secondary underline-offset-4 hover:text-foreground hover:underline"
          >
            {t("auth.login.forgotPassword")}
          </button>
        ) : null}
      </div>

      <Button
        type="button"
        variant="ghost"
        onClick={onToggleAuthType}
        data-gateway-flow-item
        data-gateway-flow-order="3"
        className="mt-4 h-auto w-full py-2 text-sm font-semibold"
      >
        {isRegister ? t("auth.register.hasAccount") : t("auth.login.noAccount")}
      </Button>
    </form>
  );
}
