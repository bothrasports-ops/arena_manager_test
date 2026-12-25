
import React, { useState, useEffect } from 'react';
import { Zap, ArrowRight, User, Lock, ShieldCheck, AlertCircle, Info, Mail, Building2, CheckCircle2, Loader2, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '../lib/supabase';
import { Sport } from '../types';
import logoImage from '../src/logo_comp.png';

interface LoginFormProps {
  onAuthSuccess: () => void;
}

const LoginForm: React.FC<LoginFormProps> = ({ onAuthSuccess }) => {
  const [isSignUp, setIsSignUp] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loginType, setLoginType] = useState<'admin' | 'user'>('admin');

  // Verification and Reset States
  const [verificationStep, setVerificationStep] = useState<'form' | 'email_confirmation_sent' | 'forgot_password'>('form');
  const [tempSignUpData, setTempSignUpData] = useState<any>(null);
  const [resendCooldown, setResendCooldown] = useState(0);

  // Forgot password states
  const [forgotStep, setForgotStep] = useState<'request' | 'verify' | 'new_password'>('request');
  const [forgotIdentifier, setForgotIdentifier] = useState('');
  const [enteredForgotOtp, setEnteredForgotOtp] = useState('');
  const [newPasswordReset, setNewPasswordReset] = useState('');

  // Form states
  const [password, setPassword] = useState('');
  const [adminName, setAdminName] = useState('');
  const [venueName, setVenueName] = useState('');
  const [selectedSports, setSelectedSports] = useState<Sport[]>([]);

  // Automatically remove legacy sandbox storage keys
  useEffect(() => {
    localStorage.removeItem('use_local_sandbox');
    localStorage.removeItem('local_sandbox_email');
    localStorage.removeItem('local_sandbox_venue_name');
    localStorage.removeItem('local_sandbox_admin_name');
  }, []);

  // Cooldown countdown for resend confirmation email
  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setInterval(() => {
      setResendCooldown(prev => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [resendCooldown]);

  const handleSendResetLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!forgotIdentifier.trim()) {
      toast.error("Please enter your registered Email or Phone Number.");
      return;
    }
    setLoading(true);

    if (forgotIdentifier.includes('@')) {
      try {
        const { error } = await supabase.auth.resetPasswordForEmail(forgotIdentifier.trim().toLowerCase(), {
          redirectTo: `${window.location.origin}${window.location.pathname}`,
        });
        if (error) {
          toast.error(error.message || "Failed to dispatch password reset link.");
        } else {
          toast.success(`Password reset instructions dispatched to ${forgotIdentifier}!`);
          setForgotStep('verify');
        }
      } catch (err: any) {
        console.warn("Supabase reset password email warning:", err);
        toast.error(err.message || "An error occurred while requesting password reset.");
      }
    } else {
      toast.error("Please enter a valid email address to receive password reset instructions.");
    }

    setLoading(false);
  };

  const handleVerifyResetOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanOtp = enteredForgotOtp.trim();
    if (!cleanOtp) {
      toast.error("Please enter the authentication code received in your email.");
      return;
    }

    setLoading(true);
    if (forgotIdentifier.includes('@')) {
      try {
        const { data, error } = await supabase.auth.verifyOtp({
          email: forgotIdentifier.trim().toLowerCase(),
          token: cleanOtp,
          type: 'recovery'
        });
        if (!error && data?.user) {
          toast.success("Identity verified via email code! Please set your new password.");
          setForgotStep('new_password');
          return;
        } else if (error) {
          toast.error(error.message || "Invalid authentication code. Please check and try again.");
          return;
        }
      } catch (err: any) {
        console.warn("Recovery verifyOtp error:", err);
        toast.error(err.message || "Invalid authentication code. Please check and try again.");
        return;
      } finally {
        setLoading(false);
      }
    }

    toast.error("Invalid authentication code. Please check and try again.");
  };

  const handleConfirmNewPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPasswordReset.length < 6) {
      toast.error("Password must be at least 6 characters.");
      return;
    }
    setLoading(true);
    try {
      const { error: updateErr } = await supabase.auth.updateUser({
        password: newPasswordReset
      });
      if (updateErr) {
        throw updateErr;
      }

      toast.success("Password reset successfully! You can now log in with your new password.");
      setVerificationStep('form');
      setForgotStep('request');
      setForgotIdentifier('');
      setEnteredForgotOtp('');
      setNewPasswordReset('');
      setPassword('');
    } catch (err: any) {
      toast.error(`Reset failed: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  const handleResendSignupEmail = async () => {
    if (!tempSignUpData?.loginEmail) return;
    if (resendCooldown > 0) {
      toast.info(`Please wait ${resendCooldown} seconds before requesting another email.`);
      return;
    }
    setLoading(true);
    try {
      const { error } = await supabase.auth.resend({
        type: 'signup',
        email: tempSignUpData.loginEmail,
        options: {
          emailRedirectTo: `${window.location.origin}${window.location.pathname}`
        }
      });
      if (error) {
        toast.error(`Resend failed: ${error.message}. (Note: Supabase limits default emails to ~3-4/hour).`);
      } else {
        toast.success(`Fresh confirmation email sent to ${tempSignUpData.loginEmail}!`);
        setResendCooldown(60);
      }
    } catch (err: any) {
      toast.error(`Resend error: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  const handleTrySignInNow = async () => {
    if (!tempSignUpData?.loginEmail || !tempSignUpData?.password) {
      setVerificationStep('form');
      setIsSignUp(false);
      return;
    }
    setLoading(true);
    try {
      // First check if Supabase session is already established
      const { data: sessionData } = await supabase.auth.getSession();
      if (sessionData?.session) {
        toast.success("Email verified! Welcome to VenueIQ.");
        onAuthSuccess();
        return;
      }

      // Try signing in with their password
      const { data, error: signInErr } = await supabase.auth.signInWithPassword({
        email: tempSignUpData.loginEmail,
        password: tempSignUpData.password
      });

      if (signInErr) {
        if (signInErr.message?.toLowerCase().includes('email not confirmed')) {
          toast.error("Email not confirmed yet. Please open your inbox and click the 'Click here to confirm' link!");
        } else {
          toast.error(signInErr.message);
        }
      } else if (data?.session) {
        toast.success("Email verified! Logged into your account successfully.");
        onAuthSuccess();
      }
    } catch (err: any) {
      toast.error(err.message || "Failed to verify session status.");
    } finally {
      setLoading(false);
    }
  };

  const toggleSport = (sport: Sport) => {
    setSelectedSports(prev =>
        prev.includes(sport)
            ? prev.filter(s => s !== sport)
            : [...prev, sport]
    );
  };

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    const safeAdminName = adminName || '';

    // Validate that User/Staff role logins do not contain '@' or '.com'
    if (loginType === 'user' && !isSignUp) {
      if (safeAdminName.includes('@') || safeAdminName.includes('.com')) {
        setError("Your username should not contain '@' symbols or domain extensions like '.com'. Please enter ONLY the simple username your Admin created for you.");
        setLoading(false);
        return;
      }
    }

    const nameOnly = safeAdminName.trim().toLowerCase().replace(/\s+/g, '');
    const loginEmail = safeAdminName.includes('@')
        ? safeAdminName.trim().toLowerCase()
        : `${nameOnly}@venueiq.local`;

    try {
      if (isSignUp) {
        if (selectedSports.length === 0) {
          throw new Error("Please select at least one sport.");
        }
        if (!password) {
          throw new Error("Password is required for new venue signup.");
        }
        // The confirmation link is emailed, so a username-only (@venueiq.local) address can't be verified
        if (!safeAdminName.includes('@')) {
          throw new Error("Please sign up with a real email address so we can send you a confirmation link.");
        }

        const { data: signUpRes, error: signUpErr } = await supabase.auth.signUp({
          email: loginEmail,
          password,
          options: {
            emailRedirectTo: `${window.location.origin}${window.location.pathname}`,
            data: {
              venue_name: venueName,
              available_sports: selectedSports,
              admin_name: safeAdminName || loginEmail.split('@')[0],
              admin_email: loginEmail,
              role: 'superAdmin'
            }
          }
        });

        if (signUpErr) throw signUpErr;

        // Supabase hides existing accounts by returning a user with no identities instead of an error
        if (signUpRes?.user && signUpRes.user.identities?.length === 0) {
          throw new Error("An account with this email already exists. Please sign in instead.");
        }

        // A session here means "Confirm email" is disabled in Supabase Auth settings
        if (signUpRes?.session) {
          console.warn("Supabase returned a session on sign-up: email confirmation is disabled for this project.");
          toast.success("Account created successfully! Welcome to VenueIQ.");
          onAuthSuccess();
          return;
        }

        setTempSignUpData({
          loginEmail,
          password,
          venueName,
          selectedSports,
          safeAdminName
        });

        setResendCooldown(60);
        setLoading(false);
        setVerificationStep('email_confirmation_sent');
        toast.success(`Confirmation link sent to ${loginEmail}! Please check your email.`);
      } else {
        // PASSWORDLESS FOR STAFF ROLE - POST-LOGIN VERIFICATION FLOW
        const staffPresetPassword = `StaffBypass_2026_NoPassRequired!`;

        if (loginType === 'user') {
          let authUser: any = null;

          try {
            // 1. Try signing in with the staff preset password
            const { data: signInData, error: signInError } = await supabase.auth.signInWithPassword({
              email: loginEmail,
              password: staffPresetPassword,
            });

            if (signInError) {
              // 2. First login: Auth user doesn't exist yet, register them under the hood
              const { data: signUpData, error: signUpError } = await supabase.auth.signUp({
                email: loginEmail,
                password: staffPresetPassword,
                options: {
                  data: {
                    admin_name: safeAdminName || loginEmail.split('@')[0],
                    venue_name: 'My Arena',
                    admin_email: loginEmail
                  }
                }
              });

              if (signUpError) throw signUpError;

              // Immediately log them in
              const { data: retryData, error: retryError } = await supabase.auth.signInWithPassword({
                email: loginEmail,
                password: staffPresetPassword,
              });

              if (retryError) throw retryError;
              authUser = retryData.user;
            } else {
              authUser = signInData.user;
            }
          } catch (authError: any) {
            throw new Error(`Staff passwordless authentication failed: ${authError.message}`);
          }

          if (!authUser) {
            throw new Error("Could not authenticate user session.");
          }

          // Trigger get_venue_safe RPC beforehand to let SECURITY DEFINER trigger the profile check,
          // which reconciles and copies/heals any pre-created user records with this new Auth ID.
          // This avoids empty profileRows due to RLS matching.
          try {
            await supabase.rpc('get_venue_safe');
          } catch (rpcErr) {
            console.warn("get_venue_safe pre-reconciliation RPC warning for user:", rpcErr);
          }

          // Real-time client-side healing: Pre-emptively update and link matching email profile to this authenticated UID.
          // This guarantees that when SELECT runs, the RLS policy (which matches auth.uid() = id) succeeds and permits full row select.
          try {
            const lowerEmail = loginEmail.trim().toLowerCase();
            const lowerName = safeAdminName.trim().toLowerCase();
            await supabase
                .from('user_profiles')
                .update({ id: authUser.id })
                .in('email', [lowerEmail, lowerName]);
          } catch (linkError) {
            console.warn("Pre-emptive staffing profile link error:", linkError);
          }

          // 3. User is now authenticated, query their profile to verify registration and role
          const { data: profileRows, error: profileErr } = await supabase
              .from('user_profiles')
              .select('*')
              .in('email', [loginEmail, safeAdminName.trim().toLowerCase()]);

          if (profileErr) {
            await supabase.auth.signOut();
            throw new Error(`Database verification failed: ${profileErr.message}`);
          }

          const hasProfile = profileRows && profileRows.length > 0;
          const foundProfile = hasProfile ? profileRows[0] : null;

          // 4. If they do not have a registered profile or they are an admin/unlinked/deactivated, sign out and reject
          if (
              !foundProfile ||
              foundProfile.role === 'admin' ||
              foundProfile.role === 'unlinked' ||
              foundProfile.venue_name === 'Deactivated'
          ) {
            await supabase.auth.signOut();
            throw new Error(`No registered Staff profile matching Username '${safeAdminName}' was found. Please ensure the admin has registered your username first.`);
          }

          // Case-insensitive verification that the staff member's venue name matches what they entered when signing in.
          const expectedVenue = String(venueName || '').trim().toLowerCase();
          const actualVenue = String(foundProfile.venue_name || '').trim().toLowerCase();
          if (expectedVenue && actualVenue !== expectedVenue) {
            await supabase.auth.signOut();
            throw new Error(`The Venue Name you entered ('${venueName}') does not match the registered venue for staff '${safeAdminName}'. Please verify your Venue Name and try again.`);
          }

          // 5. Connect the authenticated user's ID back to the pre-created profile row if it's currently empty or mismatches
          if (foundProfile.id !== authUser.id) {
            const { error: linkErr } = await supabase
                .from('user_profiles')
                .update({ id: authUser.id })
                .eq('email', foundProfile.email);

            if (linkErr) {
              console.warn("Non-blocking warning: Could not link auth UID inside user_profiles table:", linkErr);
            }
          }

          toast.success("Logged in successfully as Staff!");
          onAuthSuccess();
        } else {
          // Standard login for Admin, which ALWAYS requires a password
          if (!password) {
            throw new Error("Password is required for Admin profiles.");
          }

          let signInData: any = null;
          let signInError: any = null;

          try {
            const { data, error } = await supabase.auth.signInWithPassword({
              email: loginEmail,
              password,
            });
            signInData = data;
            signInError = error;
          } catch (err: any) {
            signInError = err;
          }

          // Handle first-time admin registration/setup if they don't exist in auth.users yet but exist in user_profiles
          if (signInError) {
            // Check if the user is unconfirmed
            if (signInError.message?.toLowerCase().includes('email not confirmed')) {
              setTempSignUpData({
                loginEmail,
                password,
                venueName: venueName || 'My Arena',
                selectedSports: [],
                safeAdminName: safeAdminName || loginEmail.split('@')[0]
              });
              setVerificationStep('email_confirmation_sent');
              toast.error("Your email is not verified yet. Please check your inbox and click the confirmation link.");
              setLoading(false);
              return;
            }

            console.log("Sign-in failed. Checking first-time administrator registration setup.");

            let signUpData: any = null;
            let signUpError: any = null;

            try {
              const { data, error } = await supabase.auth.signUp({
                email: loginEmail,
                password,
                options: {
                  emailRedirectTo: `${window.location.origin}${window.location.pathname}`,
                  data: {
                    admin_name: safeAdminName || loginEmail.split('@')[0],
                    venue_name: venueName || 'My Arena',
                    admin_email: loginEmail
                  }
                }
              });
              signUpData = data;
              signUpError = error;
            } catch (err: any) {
              signUpError = err;
            }

            if (signUpError) {
              // Registration failed (maybe already registered with wrong password)
              throw signInError;
            }

            // No identities = the email already has an account, so the original failure was a wrong password
            if (signUpData?.user && signUpData.user.identities?.length === 0) {
              throw signInError;
            }

            // First-time admin with email confirmation on: no session until they click the emailed link
            if (signUpData?.user && !signUpData.session) {
              setTempSignUpData({
                loginEmail,
                password,
                venueName: venueName || 'My Arena',
                selectedSports: [],
                safeAdminName: safeAdminName || loginEmail.split('@')[0]
              });
              setResendCooldown(60);
              setVerificationStep('email_confirmation_sent');
              toast.success(`Confirmation link sent to ${loginEmail}! Please verify your email to finish setting up your account.`);
              return;
            }

            if (signUpData?.user) {
              const authUser = signUpData.user;

              // Try to explicitly log in to retrieve valid session tokens
              try {
                const { data: retryData, error: retryError } = await supabase.auth.signInWithPassword({
                  email: loginEmail,
                  password,
                });
                if (!retryError && retryData?.user) {
                  signInData = retryData;
                } else {
                  signInData = { user: authUser };
                }
              } catch (e) {
                signInData = { user: authUser };
              }

              // Trigger get_venue_safe RPC beforehand to let SECURITY DEFINER trigger the profile check,
              // which reconciles and copies/heals any pre-created user records with this new Auth ID.
              try {
                await supabase.rpc('get_venue_safe');
              } catch (rpcErr) {
                console.warn("get_venue_safe pre-reconciliation RPC warning for new admin:", rpcErr);
              }

              // Now that we are authenticated, we can query our own profile safely through RLS
              const { data: profileRows, error: profileErr } = await supabase
                  .from('user_profiles')
                  .select('*')
                  .in('email', [loginEmail, safeAdminName.trim().toLowerCase()]);

              if (!profileErr && profileRows && profileRows.length > 0) {
                const foundProfile = profileRows[0];
                if (foundProfile.role === 'user') {
                  // Pre-created profile was mapped as staff (user role). Staff users MUST log in via email-only passwordless flow!
                  await supabase.auth.signOut();
                  throw new Error("This profile is registered as Staff. Please select 'Sign in as User' to login without a password.");
                }
                toast.success("Administrator security password registered successfully on first login!");
              } else {
                toast.success("New venue administrator account registered successfully!");
              }
            } else {
              throw signInError;
            }
          }

          const authUser = signInData?.user;
          if (!authUser) {
            throw new Error("Could not retrieve logged-in session.");
          }

          // Trigger get_venue_safe RPC beforehand to let SECURITY DEFINER trigger the profile check,
          // which reconciles and copies/heals any pre-created user records with this new Auth ID.
          try {
            await supabase.rpc('get_venue_safe');
          } catch (rpcErr) {
            console.warn("get_venue_safe pre-reconciliation RPC warning for admin:", rpcErr);
          }

          // Real-time client-side healing: Pre-emptively update and link matching email profile to this authenticated UID.
          try {
            const lowerEmail = loginEmail.trim().toLowerCase();
            const lowerName = safeAdminName.trim().toLowerCase();
            await supabase
                .from('user_profiles')
                .update({ id: authUser.id })
                .in('email', [lowerEmail, lowerName]);
          } catch (linkError) {
            console.warn("Pre-emptive admin profile link error:", linkError);
          }

          // Verify they are actually an Admin and not registered as a Staff user
          const { data: profileRows, error: profileErr } = await supabase
              .from('user_profiles')
              .select('*')
              .in('email', [loginEmail, safeAdminName.trim().toLowerCase()]);

          if (!profileErr && profileRows && profileRows.length > 0) {
            const foundProfile = profileRows[0];
            if (foundProfile.role === 'user') {
              await supabase.auth.signOut();
              throw new Error("This profile is registered as Staff. Please choose 'Sign in as User' to login without a password.");
            }
          }

          onAuthSuccess();
        }
      }
    } catch (err: any) {
      setError(err.message || "An error occurred during authentication.");
    } finally {
      setLoading(false);
    }
  };

  if (verificationStep === 'email_confirmation_sent') {
    return (
        <div className="min-h-screen flex items-center justify-center bg-slate-50 px-4 py-12">
          <div className="max-w-md w-full animate-in fade-in zoom-in-95 duration-500">
            <div className="text-center mb-8">
              <div className="relative inline-flex items-center justify-center w-20 h-20 bg-indigo-50 border-2 border-indigo-200 rounded-3xl mb-4 text-indigo-600 shadow-md">
                <Mail className="w-10 h-10 animate-bounce duration-1000" />
                <span className="absolute -top-1 -right-1 flex h-4 w-4">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-4 w-4 bg-emerald-500"></span>
              </span>
              </div>
              <h1 className="text-3xl font-black text-slate-900 tracking-tight">Confirm Your Email</h1>
              <p className="text-slate-500 text-sm font-medium mt-2">
                We sent a verification link to:
              </p>
              <p className="font-bold text-slate-800 text-base mt-2 bg-slate-100/90 inline-block px-4 py-1.5 rounded-xl border border-slate-200 font-mono">
                {tempSignUpData?.loginEmail}
              </p>
            </div>

            <div className="bg-white p-7 rounded-3xl shadow-xl border border-slate-200 space-y-6">
              <div className="bg-indigo-50/70 border border-indigo-100 rounded-2xl p-4 space-y-3">
                <div className="flex items-center gap-2 font-bold text-indigo-950 text-sm">
                  <CheckCircle2 className="w-5 h-5 text-indigo-600 shrink-0" />
                  Next Steps:
                </div>
                <ol className="list-decimal list-inside text-xs text-indigo-900/90 space-y-2 pl-1 leading-relaxed font-medium">
                  <li>Open the confirmation email in your inbox.</li>
                  <li>Click the <strong>"Confirm your mail"</strong> or <strong>"Click here to confirm"</strong> link.</li>
                  <li>You'll be automatically redirected right back into VenueIQ with your verification complete!</li>
                </ol>
              </div>

              <div className="flex items-center justify-center gap-2 text-xs font-semibold text-slate-500 bg-slate-50 py-2.5 px-4 rounded-xl border border-slate-200">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
                <span>Awaiting email confirmation link click...</span>
              </div>

              <div className="space-y-3 pt-1">
                <button
                    type="button"
                    disabled={loading}
                    onClick={handleTrySignInNow}
                    className="w-full py-4 bg-indigo-600 text-white rounded-2xl font-bold flex items-center justify-center gap-2 hover:bg-indigo-700 transition-all shadow-xl shadow-indigo-100 disabled:opacity-70"
                >
                  {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : "I've Clicked the Link, Continue to App"}
                </button>

                <button
                    type="button"
                    disabled={loading || resendCooldown > 0}
                    onClick={handleResendSignupEmail}
                    className="w-full py-3.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-2xl font-bold flex items-center justify-center gap-2 transition-all disabled:opacity-50 text-sm"
                >
                  <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
                  {resendCooldown > 0
                      ? `Resend Email in ${resendCooldown}s`
                      : 'Resend Confirmation Email'}
                </button>
              </div>

              <div className="pt-2 border-t border-slate-100 text-center">
                <button
                    type="button"
                    onClick={() => {
                      setVerificationStep('form');
                      setIsSignUp(false);
                      setTempSignUpData(null);
                    }}
                    className="text-xs font-bold text-slate-500 hover:text-slate-800 transition-colors"
                >
                  Back to Sign In
                </button>
              </div>

              {/* Email Troubleshooting Card */}
              <div className="p-4 bg-amber-50/70 border border-amber-200/80 rounded-2xl space-y-2 text-xs text-amber-900">
                <div className="font-bold flex items-center gap-1.5 text-amber-950">
                  <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                  Didn't receive the email?
                </div>
                <ul className="list-disc list-inside space-y-1 text-amber-800 leading-relaxed pl-1 text-[11px]">
                  <li>Check your <strong>Spam / Junk</strong> or <strong>Promotions</strong> folder.</li>
                  <li>Make sure <strong>{tempSignUpData?.loginEmail}</strong> was entered correctly.</li>
                  <li>Supabase free tier rate-limits default emails to ~3-4 per hour.</li>
                </ul>
              </div>
            </div>
          </div>
        </div>
    );
  }

  if (verificationStep === 'forgot_password') {
    return (
        <div className="min-h-screen flex items-center justify-center bg-slate-50 px-4 py-12">
          <div className="max-w-md w-full animate-in fade-in zoom-in-95 duration-500">
            <div className="text-center mb-10">
              <h1 className="text-4xl font-black text-slate-900 tracking-tight">Reset Password</h1>
              <p className="text-slate-500 font-medium mt-2">
                Recover access to your administrator account instantly.
              </p>
            </div>

            <div className="bg-white p-8 rounded-3xl shadow-xl border border-slate-200">
              {forgotStep === 'request' && (
                  <form onSubmit={handleSendResetLink} className="space-y-6">
                    <div className="space-y-2">
                      <label className="text-sm font-bold text-slate-700 uppercase tracking-wider ml-1">Email or Phone Number</label>
                      <input
                          required
                          type="text"
                          value={forgotIdentifier}
                          onChange={(e) => setForgotIdentifier(e.target.value)}
                          className="w-full px-4 py-4 bg-slate-50 border border-slate-200 rounded-2xl outline-none focus:ring-4 focus:ring-indigo-500/10 focus:border-indigo-500 transition-all font-medium"
                          placeholder="Enter email or +1234567890"
                      />
                    </div>

                    <button
                        type="submit"
                        disabled={loading}
                        className="w-full py-4 bg-indigo-600 text-white rounded-2xl font-bold flex items-center justify-center gap-2 hover:bg-indigo-700 transition-all shadow-xl shadow-indigo-100 disabled:opacity-70"
                    >
                      {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : 'Send Verification Code'}
                    </button>

                    <button
                        type="button"
                        onClick={() => setVerificationStep('form')}
                        className="w-full text-center text-xs font-bold text-slate-500 hover:text-slate-700 transition-colors"
                    >
                      Back to Sign In
                    </button>
                  </form>
              )}

              {forgotStep === 'verify' && (
                  <form onSubmit={handleVerifyResetOtp} className="space-y-6">
                    <p className="text-xs text-slate-500 text-center leading-relaxed mb-4">
                      We have sent an authentication code to <span className="font-bold text-slate-700">{forgotIdentifier}</span>. Please enter it below.
                    </p>

                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <label className="text-sm font-bold text-slate-700 uppercase tracking-wider ml-1">Authentication Code</label>
                        <span className="text-xs font-medium text-slate-400">From reset email</span>
                      </div>
                      <input
                          required
                          type="text"
                          maxLength={10}
                          value={enteredForgotOtp}
                          onChange={(e) => setEnteredForgotOtp(e.target.value.replace(/\D/g, ''))}
                          className="w-full px-4 py-4 text-center text-2xl font-black tracking-widest bg-slate-50 border border-slate-200 rounded-2xl outline-none focus:ring-4 focus:ring-indigo-500/10 focus:border-indigo-500 transition-all font-mono"
                          placeholder="00000000"
                      />
                    </div>

                    <button
                        type="submit"
                        className="w-full py-4 bg-indigo-600 text-white rounded-2xl font-bold flex items-center justify-center gap-2 hover:bg-indigo-700 transition-all shadow-xl shadow-indigo-100"
                    >
                      Verify Code
                    </button>

                    <button
                        type="button"
                        onClick={() => setForgotStep('request')}
                        className="w-full text-center text-xs font-bold text-slate-500 hover:text-slate-700 transition-colors"
                    >
                      Resend Code
                    </button>
                  </form>
              )}

              {forgotStep === 'new_password' && (
                  <form onSubmit={handleConfirmNewPassword} className="space-y-6">
                    <div className="space-y-2">
                      <label className="text-sm font-bold text-slate-700 uppercase tracking-wider ml-1">Set New Password</label>
                      <input
                          required
                          type="password"
                          value={newPasswordReset}
                          onChange={(e) => setNewPasswordReset(e.target.value)}
                          className="w-full px-4 py-4 bg-slate-50 border border-slate-200 rounded-2xl outline-none focus:ring-4 focus:ring-indigo-500/10 focus:border-indigo-500 transition-all font-medium"
                          placeholder="••••••••"
                      />
                    </div>

                    <button
                        type="submit"
                        disabled={loading}
                        className="w-full py-4 bg-indigo-600 text-white rounded-2xl font-bold flex items-center justify-center gap-2 hover:bg-indigo-700 transition-all shadow-xl shadow-indigo-100 disabled:opacity-70"
                    >
                      {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : 'Update & Save Password'}
                    </button>
                  </form>
              )}
            </div>
          </div>
        </div>
    );
  }

  return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 px-4 py-12">
        <div className="max-w-md w-full animate-in fade-in zoom-in-95 duration-700">
          <div className="text-center mb-10">
            <div className="relative inline-flex items-center justify-center w-24 h-24 bg-white rounded-3xl shadow-xl shadow-slate-200/50 mb-6 border-2 border-slate-100 p-2 group overflow-hidden">
              <img
                  src={logoImage}
                  alt="VenueIQ Logo"
                  className="w-full h-full object-contain group-hover:scale-110 transition-transform duration-500"
                  referrerPolicy="no-referrer"
              />
              <div className="absolute inset-0 bg-slate-950/5 opacity-0 group-hover:opacity-100 transition-opacity duration-500 pointer-events-none" />
            </div>
            <h1 className="text-4xl font-black text-slate-900 tracking-tight">VenueIQ</h1>
            <p className="text-slate-500 font-medium mt-2 italic flex items-center justify-center gap-2">
              Intelligence for Modern Venues
            </p>
          </div>

          <div className="bg-white p-8 rounded-3xl shadow-xl border border-slate-200">
            <div className="flex bg-slate-100 p-1 rounded-2xl mb-6">
              <button
                  type="button"
                  onClick={() => {
                    setIsSignUp(false);
                    setError(null);
                  }}
                  className={`flex-1 py-2.5 rounded-xl text-sm font-bold transition-all ${!isSignUp ? 'bg-white text-indigo-600 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
              >
                Sign In
              </button>
              <button
                  type="button"
                  onClick={() => {
                    setIsSignUp(true);
                    setError(null);
                  }}
                  className={`flex-1 py-2.5 rounded-xl text-sm font-bold transition-all ${isSignUp ? 'bg-white text-indigo-600 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
              >
                Sign Up
              </button>
            </div>

            {!isSignUp && (
                <div className="grid grid-cols-2 gap-2 bg-slate-50 p-1 rounded-2xl border border-slate-100 mb-6">
                  <button
                      type="button"
                      onClick={() => {
                        setLoginType('admin');
                        setError(null);
                      }}
                      className={`py-2 rounded-xl text-xs font-black transition-all flex items-center justify-center gap-1.5 ${
                          loginType === 'admin'
                              ? 'bg-white text-indigo-600 border border-slate-200/60 shadow-sm font-black'
                              : 'text-slate-500 hover:text-slate-700 font-bold'
                      }`}
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    Sign in as Admin
                  </button>
                  <button
                      type="button"
                      onClick={() => {
                        setLoginType('user');
                        setError(null);
                      }}
                      className={`py-2 rounded-xl text-xs font-black transition-all flex items-center justify-center gap-1.5 ${
                          loginType === 'user'
                              ? 'bg-white text-indigo-600 border border-slate-200/60 shadow-sm font-black'
                              : 'text-slate-500 hover:text-slate-700 font-bold'
                      }`}
                  >
                    <User className="w-3.5 h-3.5" />
                    Sign in as User
                  </button>
                </div>
            )}

            <form onSubmit={handleAuth} className="space-y-6">
              {error && (
                  <div className="space-y-3 animate-in slide-in-from-top-2">
                    <div className="bg-rose-50 border border-rose-100 text-rose-600 p-3 rounded-xl flex items-start gap-2 text-sm font-semibold">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <div>
                        <span className="font-bold">{error}</span>
                        {error.toLowerCase().includes('email not confirmed') && (
                            <p className="text-xs font-medium text-rose-500 mt-1 leading-normal">
                              Your Supabase project specifies that new signup emails must be verified before logging in.
                            </p>
                        )}
                      </div>
                    </div>

                    {error.toLowerCase().includes('email not confirmed') && (
                        <div className="bg-amber-50/70 border border-amber-200 text-amber-900 p-4 rounded-xl space-y-3 text-xs leading-normal">
                          <div className="flex items-center gap-1.5 font-bold text-amber-800">
                            <Info className="w-4 h-4 shrink-0" />
                            <span>How to Resolve This in Supabase Dashboard</span>
                          </div>

                          <div className="space-y-2">
                            <div className="p-2 bg-white rounded-lg border border-amber-100 shadow-xs">
                              <span className="font-extrabold text-amber-800 block mb-0.5">🚀 Option A: Disable Verification (Recommended for Dev)</span>
                              <p className="text-[11px] text-slate-600 leading-relaxed">
                                This lets you sign in instantly without verifying emails:
                              </p>
                              <ol className="list-decimal pl-4 mt-1 space-y-1 text-[10px] text-slate-500">
                                <li>Go to your <strong>Supabase Dashboard</strong>.</li>
                                <li>Click <strong>Authentication</strong> (key icon in left sidebar).</li>
                                <li>Select <strong>Providers</strong> &gt; expand the <strong>Email</strong> row.</li>
                                <li>Find <strong>Confirm Email</strong> and toggle it <strong>OFF</strong>.</li>
                                <li>Click <strong>Save</strong> at the bottom.</li>
                              </ol>
                            </div>

                            <div className="p-2 bg-white rounded-lg border border-amber-100 shadow-xs">
                              <span className="font-extrabold text-amber-800 block mb-0.5">🔑 Option B: Manually Confirm Current User</span>
                              <ol className="list-decimal pl-4 space-y-1 text-[10px] text-slate-500">
                                <li>In your <strong>Supabase Dashboard</strong>, click <strong>Authentication</strong>.</li>
                                <li>Go to <strong>Users</strong>.</li>
                                <li>Find your registered email row (e.g., <code className="bg-slate-100 px-1 rounded font-mono">bothrasports@gmail.com</code>).</li>
                                <li><strong>Scroll the table horizontally to the far right</strong> to find the <strong className="text-indigo-600 font-extrabold">Three Dots (...)</strong> actions menu.</li>
                                <li>Click the <strong className="text-indigo-600 font-extrabold">Three Dots (...)</strong> actions button &gt; select <strong className="text-indigo-600 font-extrabold">Confirm User</strong>.</li>
                              </ol>
                            </div>
                          </div>
                        </div>
                    )}
                  </div>
              )}

              <div className="space-y-2">
                <label className="text-sm font-bold text-slate-700 uppercase tracking-wider ml-1">
                  {isSignUp ? 'Email / Username' : (loginType === 'user' ? 'Username' : 'Email / Username')}
                </label>
                <div className="relative group">
                  {loginType === 'user' && !isSignUp ? (
                      <User className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400 group-focus-within:text-indigo-500 transition-colors" />
                  ) : (
                      <Mail className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400 group-focus-within:text-indigo-500 transition-colors" />
                  )}
                  <input
                      required
                      type="text"
                      value={adminName}
                      onChange={(e) => setAdminName(e.target.value)}
                      className="w-full pl-12 pr-4 py-4 bg-slate-50 border border-slate-200 rounded-2xl outline-none focus:ring-4 focus:ring-indigo-500/10 focus:border-indigo-500 transition-all font-medium"
                      placeholder={isSignUp ? 'name@example.com' : (loginType === 'user' ? 'Enter Registered Username' : 'name@example.com')}
                  />
                </div>
              </div>

              {(isSignUp || (loginType === 'user' && !isSignUp)) && (
                  <div className="space-y-2 animate-in fade-in slide-in-from-top-1">
                    <label className="text-sm font-bold text-slate-700 uppercase tracking-wider ml-1">Venue Name</label>
                    <div className="relative group">
                      <Building2 className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400 group-focus-within:text-indigo-500 transition-colors" />
                      <input
                          required
                          type="text"
                          value={venueName}
                          onChange={(e) => setVenueName(e.target.value)}
                          className="w-full pl-12 pr-4 py-4 bg-slate-50 border border-slate-200 rounded-2xl outline-none focus:ring-4 focus:ring-indigo-500/10 focus:border-indigo-500 transition-all font-medium"
                          placeholder={loginType === 'user' ? 'Enter Registered Venue Name' : 'Pro Sports Arena'}
                      />
                    </div>
                  </div>
              )}

              {isSignUp && (
                  <div className="space-y-3">
                    <label className="text-sm font-bold text-slate-700 uppercase tracking-wider ml-1">Available Sports</label>
                    <div className="grid grid-cols-2 gap-2">
                      {Object.values(Sport).map(sport => (
                          <button
                              key={sport}
                              type="button"
                              onClick={() => toggleSport(sport)}
                              className={`flex items-center gap-2 px-3 py-2.5 rounded-xl border text-xs font-bold transition-all ${
                                  selectedSports.includes(sport)
                                      ? 'bg-indigo-50 border-indigo-200 text-indigo-700'
                                      : 'bg-slate-50 border-slate-200 text-slate-500 hover:border-slate-300'
                              }`}
                          >
                            {selectedSports.includes(sport) ? (
                                <CheckCircle2 className="w-4 h-4" />
                            ) : (
                                <div className="w-4 h-4 rounded-full border-2 border-slate-200" />
                            )}
                            {sport}
                          </button>
                      ))}
                    </div>
                  </div>
              )}

              {(isSignUp || loginType === 'admin') && (
                  <div className="space-y-2">
                    <div className="flex justify-between items-center ml-1">
                      <label className="text-sm font-bold text-slate-700 uppercase tracking-wider">Password</label>
                      {!isSignUp && loginType === 'admin' && (
                          <button
                              type="button"
                              onClick={() => setVerificationStep('forgot_password')}
                              className="text-xs font-bold text-indigo-600 hover:text-indigo-800 transition-colors"
                          >
                            Forgot Password?
                          </button>
                      )}
                    </div>
                    <div className="relative group">
                      <Lock className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400 group-focus-within:text-indigo-500 transition-colors" />
                      <input
                          required={isSignUp || loginType === 'admin'}
                          type="password"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          className="w-full pl-12 pr-4 py-4 bg-slate-50 border border-slate-200 rounded-2xl outline-none focus:ring-4 focus:ring-indigo-500/10 focus:border-indigo-500 transition-all font-medium"
                          placeholder="••••••••"
                      />
                    </div>
                  </div>
              )}

              <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-4 bg-indigo-600 text-white rounded-2xl font-bold flex items-center justify-center gap-2 hover:bg-indigo-700 transition-all shadow-xl shadow-indigo-100 hover:shadow-indigo-200 active:scale-95 disabled:opacity-70 disabled:cursor-not-allowed"
              >
                {loading ? (
                    <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                    <>
                      {isSignUp ? 'Create Venue Profile' : 'Enter Dashboard'}
                      <ArrowRight className="w-5 h-5" />
                    </>
                )}
              </button>

            </form>

            {!isSignUp && (
                <div className="mt-8 pt-6 border-t border-slate-100">
                  <div className="bg-slate-50 p-4 rounded-2xl border border-slate-100">
                    <div className="flex items-center gap-2 mb-2 text-slate-600">
                      <Info className="w-4 h-4" />
                      <span className="text-xs font-bold uppercase tracking-wider">Authentication Guide</span>
                    </div>
                    <p className="text-[10px] text-slate-500 leading-relaxed">
                      <strong>Administrators:</strong> Sign in with email and secret password.<br/>
                      <strong>Staff / Users:</strong> Choose &apos;Sign in as User&apos; and type only your registered Username (no password required).
                    </p>
                  </div>
                </div>
            )}
          </div>

          <p className="text-center text-slate-400 text-xs mt-8 flex items-center justify-center gap-2">
            <ShieldCheck className="w-3.5 h-3.5" />
            Secure Cloud Authentication &bull; v1.1.0
          </p>
        </div>
      </div>
  );
};

export default LoginForm;
