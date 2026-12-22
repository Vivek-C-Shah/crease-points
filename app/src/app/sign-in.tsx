import { useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Appear, StumpsHit } from "@/components/cricket";
import { C, F, GAP, R } from "@/components/theme";
import { Button, Card, Field, Hero, Muted, Notice } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";

export default function SignIn() {
  const { signIn, pendingInvite } = useAuth();
  const [step, setStep] = useState<"phone" | "code">("phone");
  const [phone, setPhone] = useState("");
  const [teamCode, setTeamCode] = useState("");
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
      const r = await api.otpStart(phone, {
        team_code: teamCode.trim() || undefined,
        invite_token: !teamCode.trim() && pendingInvite ? pendingInvite : undefined,
      });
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
        <ScrollView contentContainerStyle={{ flexGrow: 1, padding: GAP.lg, justifyContent: "center", gap: GAP.lg }} keyboardShouldPersistTaps="handled">
          <Appear>
            <Hero style={{ alignItems: "center", paddingVertical: GAP.xl, borderRadius: R.lg }}>
              <View style={{ backgroundColor: "rgba(255,255,255,0.9)", borderRadius: R.md, paddingHorizontal: GAP.md, paddingTop: GAP.sm }}>
                <StumpsHit height={60} />
              </View>
              <Text style={{ fontFamily: F.displayItalic, fontSize: 46, color: "#FFFFFF", lineHeight: 50 }}>
                Crease<Text style={{ color: C.gold }}>Points</Text>
              </Text>
              <Text style={{ color: C.navySoft, textAlign: "center", fontSize: 15 }}>Points for every run, wicket, catch and misfield.</Text>
            </Hero>
          </Appear>

          <Card style={{ gap: GAP.lg }}>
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
              {pendingInvite ? null : (
                <Field
                  label="Team code"
                  value={teamCode}
                  onChangeText={(t) => setTeamCode(t.toUpperCase())}
                  autoCapitalize="characters"
                  autoCorrect={false}
                  placeholder="6 letters from your admin"
                  hint="Your team admin shares it on WhatsApp. It keeps strangers out."
                  onSubmitEditing={sendCode}
                />
              )}
              <Button title="Send code" onPress={sendCode} loading={busy} disabled={phone.replace(/\D/g, "").length < 10} />
            </>
          ) : (
            <>
              <Muted>{devCode ? `Signing in as ${normalized}.` : `Code sent to ${normalized}.`}</Muted>
              {devCode ? <Notice tone="good">Your sign-in code: {devCode}</Notice> : null}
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
          </Card>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
