import { useState } from "react";
import { KeyboardAvoidingView, Platform, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { C, GAP } from "@/components/theme";
import { Button, Field, H1, Muted, Notice, Txt } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";

export default function SignIn() {
  const { signIn, pendingInvite } = useAuth();
  const [step, setStep] = useState<"phone" | "code">("phone");
  const [phone, setPhone] = useState("");
  const [normalized, setNormalized] = useState("");
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [devCode, setDevCode] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function sendCode() {
    setBusy(true);
    setError(null);
    try {
      const r = await api.otpStart(phone);
      setNormalized(r.phone);
      setDevCode(r.dev_code);
      setStep("code");
    } catch (e) {
      setError(e instanceof ApiError && e.status === 422 ? "Enter a valid mobile number." : (e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function verify() {
    setBusy(true);
    setError(null);
    try {
      const r = await api.otpVerify(normalized, code.trim(), name.trim());
      // The root guard takes over from here and opens the team list (or the pending invite).
      await signIn(r.access_token, r.user);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
        <View style={{ flex: 1, padding: GAP.xl, justifyContent: "center", gap: GAP.lg }}>
          <View style={{ gap: GAP.xs }}>
            <H1 style={{ fontSize: 32, color: C.primary }}>CreasePoints</H1>
            <Txt>Points for every run, wicket, catch and misfield.</Txt>
          </View>

          {pendingInvite ? <Notice tone="good">Sign in to join your team.</Notice> : null}

          {step === "phone" ? (
            <>
              <Field
                label="Mobile number"
                value={phone}
                onChangeText={setPhone}
                keyboardType="phone-pad"
                autoComplete="tel"
                textContentType="telephoneNumber"
                placeholder="98765 43210"
                hint="Indian numbers can skip +91."
                onSubmitEditing={sendCode}
              />
              <Button title="Send code" onPress={sendCode} loading={busy} disabled={phone.replace(/\D/g, "").length < 10} />
            </>
          ) : (
            <>
              <Muted>Code sent to {normalized}.</Muted>
              {devCode ? <Notice>Dev server code: {devCode}</Notice> : null}
              <Field
                label="Code"
                value={code}
                onChangeText={setCode}
                keyboardType="number-pad"
                autoComplete="sms-otp"
                textContentType="oneTimeCode"
                maxLength={8}
                autoFocus
              />
              <Field
                label="Your name"
                value={name}
                onChangeText={setName}
                autoCapitalize="words"
                placeholder="As your teammates know you"
                hint="Needed the first time you sign in."
                onSubmitEditing={verify}
              />
              <Button title="Verify" onPress={verify} loading={busy} disabled={code.trim().length < 4} />
              <Button
                kind="ghost"
                title="Use a different number"
                onPress={() => {
                  setStep("phone");
                  setCode("");
                  setError(null);
                }}
              />
            </>
          )}
          {error ? <Notice tone="bad">{error}</Notice> : null}
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
