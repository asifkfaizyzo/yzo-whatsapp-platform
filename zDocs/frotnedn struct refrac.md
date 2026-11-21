PART B: Frontend Instruction Document (For Kiran + Vibe Coding Tool)

    Instructions for the AI coding assistant: You are refactoring the auth pages of a React + Vite + Tailwind project called SudoReply (tenant-web). Follow these specifications exactly. Do not invent new patterns — replicate the existing codebase conventions described below.

1. Project Conventions to Follow
1.1 File Organization Pattern (from InboxPage.jsx)

Each page gets its own folder under src/pages/. Shared components, hooks, and utils live in a comps/ subfolder inside the page folder, NOT in src/components/.

text

src/pages/Inbox/
├── InboxPage.jsx          ← main page (orchestrator)
└── comps/
    ├── hooks/
    │   ├── useInboxConversations.js
    │   ├── useInboxMessages.js
    │   └── ...
    ├── modals/
    │   ├── ArchivedChatsModal.jsx
    │   └── ...
    ├── utils/
    │   └── inboxHelpers.js
    ├── ChatSidebar.jsx
    ├── ChatHeader.jsx
    └── ...

Apply this same pattern to auth pages.
1.2 Styling Pattern

The existing auth pages use a self-contained AUTH_STYLES CSS string injected via <style>{AUTH_STYLES}</style>. Key classes:

    .sr-input — text input (46px height, 12px radius, border #e6eaf1)
    .sr-input-error — red border variant
    .sr-btn-primary — blue button (#125fe2, 46px height, 12px radius)
    .sr-btn-secondary — white outlined button
    .sr-animate-fade-in-slide — entrance animation

Reuse these exact classes. Copy the AUTH_STYLES string into each page file (current convention — they're self-contained).
1.3 Form Pattern

Use the existing useFormHandler hook from src/hooks/useFormHandler.js:

JavaScript

import { useFormHandler } from "../../hooks/useFormHandler";

const { register, onSubmit, generalError, formState: { errors, isSubmitting } } = useFormHandler({
  schema: myZodSchema,
  defaultValues: { email: "", password: "" },
  onSubmitService: (data) => apiCall(data),
  onSuccess: (result) => { navigate("/somewhere"); },
});

1.4 Toast Pattern

JavaScript

import { useToast } from "../../context/ToastContext";
const toast = useToast();
toast.success("Account created!");
toast.error("Invalid credentials");
toast.warning("Please fix the errors");

1.5 Icons

Use lucide-react: Mail, Lock, Eye, EyeOff, User, Loader2, ArrowRight, ArrowLeft, Check, Building2, Globe, Phone, Users, MessageSquare, CheckCircle2, Sparkles, RefreshCw, AlertCircle.
1.6 API Pattern

All API calls go through src/api/auth.js which uses the axios instance from src/api/axios.js. The axios instance auto-attaches Bearer tokens and handles 401 refresh.
2. Target File Structure

text

tenant-web/src/pages/auth/
├── Login/
│   ├── LoginPage.jsx                    ← main login page
│   └── comps/
│       └── LoginForm.jsx                ← email/username + password form
│
├── Signup/
│   ├── SignupPage.jsx                   ← stepper shell (orchestrator)
│   └── comps/
│       ├── CreateAccount.jsx            ← Step 1: email + password + terms + OAuth
│       ├── CreatePassword.jsx           ← Step 1.5: OAuth only, set password
│       ├── ProfileSetup.jsx             ← Step 2: firstName + lastName + username
│       ├── EmailOTP.jsx                 ← Step 3: verify email with 6-digit code
│       ├── CompanyDetails.jsx           ← Step 4: tenantName + websiteUrl
│       ├── BusinessDetails.jsx          ← Step 5: phone + companySize + useCase
│       ├── SelectPlan.jsx               ← Step 6: plan selection
│       ├── CreateAgents.jsx             ← Step 7: create first agents
│       ├── SignupComplete.jsx           ← Success screen → redirect to dashboard
│       └── hooks/
│           └── useSignupStepper.js      ← step state management hook
│
├── ForgotPassword/
│   ├── ForgotPasswordPage.jsx
│   └── comps/
│       └── ForgotPasswordForm.jsx
│
├── ResetPassword/
│   ├── ResetPasswordPage.jsx
│   └── comps/
│       └── ResetPasswordForm.jsx
│
└── SetUsername/
    └── SetUsernamePage.jsx              ← Legacy guard: force old users to pick username

3. API Contract (Backend Endpoints)

These are the endpoints the frontend will call. The backend is being built in parallel — code to these exact contracts.
3.1 Signup

text

POST /tenant/auth/signup
Body: { email: string, password: string, recaptchaToken?: string }
Response 201: {
  success: true,
  message: "Account created",
  data: {
    accessToken: string,
    refreshToken: string,
    user: { id, email, type: "TENANT", onboardingStep: 1, onboardingCompleted: false }
  }
}
Error 409: { success: false, message: "An account with this email already exists" }
Error 422: { success: false, message: "Password does not meet requirements" }

3.2 Login

text

POST /tenant/auth/login
Body: { identifier: string, password: string }
  // identifier = email (contains @) or username (no @)
Response 200: {
  success: true,
  data: {
    accessToken, refreshToken,
    user: {
      id, email, username, firstName, lastName, type: "TENANT"|"USER",
      status, onboardingStep, onboardingCompleted,
      requiresUsernameSetup: boolean  // true if legacy user with no username
    }
  }
}
Error 401: { success: false, message: "Invalid credentials" }
Error 403: { success: false, message: "Your account has been blocked" }

3.3 Google Signup

text

POST /tenant/auth/google-signup
Body: { credential: string }  // Google id_token
Response 200: {
  success: true,
  data: {
    accessToken, refreshToken,
    user: { id, email, firstName, lastName, type: "TENANT", onboardingStep: 1, needsPassword: true|false }
  }
}
// If needsPassword=true → show CreatePassword screen
// If needsPassword=false → email already had password, skip to ProfileSetup

3.4 Facebook Signup

text

POST /tenant/auth/facebook-signup
Body: { accessToken: string }
Response: same shape as Google signup

3.5 Google/Facebook Login

text

POST /tenant/auth/google-login
Body: { credential: string }
Response 200: { success: true, data: { accessToken, refreshToken, user: { ...onboardingStep, requiresUsernameSetup } } }
Error 404: { success: false, message: "No account found. Please sign up." }

3.6 Onboarding Profile (Step 2)

text

PUT /tenant/auth/onboarding/profile
Headers: Authorization: Bearer <token>
Body: { firstName: string, lastName: string, username: string }
Response 200: { success: true, data: { user: { ...updated, onboardingStep: 2 } } }
Error 409: { success: false, message: "Username is already taken" }

3.7 Username Check

text

GET /tenant/auth/check-username?q=johndoe
Response 200: { success: true, data: { available: true } }
Response 200: { success: true, data: { available: false, suggestions: ["john_doe", "johnd", ...] } }

3.8 Username Suggestions

text

GET /tenant/auth/username-suggestions?firstName=John&lastName=Doe
Response 200: { success: true, data: { suggestions: ["john_doe", "johndoe", "john_d", "j_doe"] } }

3.9 Verify Email

text

POST /tenant/auth/onboarding/verify-email
Headers: Authorization: Bearer <token>
Body: { otp: string }  // 6-digit code
Response 200: { success: true, data: { user: { ...onboardingStep: 3 } } }
Error 410: { success: false, message: "Verification code expired" }

3.10 Resend OTP

text

POST /tenant/auth/onboarding/resend-otp
Headers: Authorization: Bearer <token>
Response 200: { success: true, message: "New code sent" }

3.11 Update Onboarding Step

text

PUT /tenant/auth/onboarding/step
Headers: Authorization: Bearer <token>
Body: { step: number, data: object }
  // step 4: { tenantName, websiteUrl }
  // step 5: { phone, companySize, useCase }
  // step 6: { planId }
  // step 7: { agents: [{ name, email, username, password }] }
Response 200: { success: true, data: { user: { ...onboardingStep: nextStep } } }

3.12 Set Password (OAuth)

text

PUT /tenant/auth/onboarding/set-password
Headers: Authorization: Bearer <token>
Body: { password: string }
Response 200: { success: true, data: { user: { ...onboardingStep: 2 } } }

3.13 Legacy Set Username

text

PUT /tenant/auth/set-username
Headers: Authorization: Bearer <token>
Body: { username: string }
Response 200: { success: true }

3.14 Logout / Refresh / Forgot / Reset

Same as current — keep existing api/auth.js functions for these, just update paths.
4. Component Specifications
4.1 SignupPage.jsx (Stepper Shell)

Role: Orchestrator. Manages currentStep state, renders the active step component, handles transitions.

Pattern: Follow OnboardingPage.jsx from Cureli (provided in context). Use AnimatePresence from framer-motion for step transitions.

State:

JavaScript

const [step, setStep] = useState(1);
const [userData, setUserData] = useState(null); // accumulates data across steps
const [isOAuth, setIsOAuth] = useState(false);
const [needsPassword, setNeedsPassword] = useState(false);

Step routing:

text

step 1 → <CreateAccount />
step 1.5 → <CreatePassword /> (only if isOAuth && needsPassword)
step 2 → <ProfileSetup />
step 3 → <EmailOTP /> (skip if isOAuth — Google/FB verified email)
step 4 → <CompanyDetails />
step 5 → <BusinessDetails />
step 6 → <SelectPlan />
step 7 → <CreateAgents />
step 8 → <SignupComplete />

On mount: Check useAuthStore — if user is logged in and onboardingCompleted === false, resume at user.onboardingStep.

Progress bar: Show "Step X of 7" with a blue progress bar (same as current Register.jsx).
4.2 CreateAccount.jsx (Step 1)

Fields: Email, Password, Terms checkbox.
OAuth buttons: Google + Facebook at top.
Layout: Match the mockup:

text

Create Account
Email [input]
Password [input with show/hide toggle]
  • 8+ chars  • uppercase  • lowercase  • number  • special
☐ I agree with Terms and Privacy Policies
[Create Account]
── or ──
[Google] [Facebook]
Already have an account? Log in
reCAPTCHA notice

Password strength: Show inline pill badges (like Cureli's PasswordRuleInline):

React

const PasswordRule = ({ valid, text }) => (
  <span className={`px-2 py-[3px] rounded-full border text-[10px] ${valid ? "border-green-500 text-green-600" : "border-gray-400 text-gray-500"}`}>
    {valid ? "✔" : "•"} {text}
  </span>
);

On submit: Call POST /tenant/auth/signup. On success → store tokens in useAuthStore → setStep(2).

On Google click: Call POST /tenant/auth/google-signup. If needsPassword → setStep(1.5). Else → setStep(2).
4.3 CreatePassword.jsx (Step 1.5, OAuth only)

Fields: Password only (email is already set from OAuth).
Layout:

text

Create Your Password
Password [input]
  • 8+ chars  • uppercase  • lowercase  • number  • special
[Continue]

On submit: Call PUT /tenant/auth/onboarding/set-password. On success → setStep(2).
4.4 ProfileSetup.jsx (Step 2)

Fields: First Name, Last Name, Username.
Layout:

text

Set Up Your Profile
First Name [input] (prefilled if OAuth)
Last Name [input] (prefilled if OAuth)
Username [input with real-time availability indicator]
  Suggestions: jane_doe, janedoe, jane_d, j_doe  (clickable chips)
[Continue]

Username behavior:

    As user types firstName/lastName → debounce 500ms → call GET /tenant/auth/username-suggestions
    As user types username → debounce 500ms → call GET /tenant/auth/check-username
    Show green checkmark or red X next to username field
    Clicking a suggestion chip fills the username field
    Username validation: 4+ chars, [a-z0-9_] only, lowercase

On submit: Call PUT /tenant/auth/onboarding/profile. On success → setStep(3) (or skip to 4 if OAuth).
4.5 EmailOTP.jsx (Step 3)

Fields: 6-digit OTP input.
Layout:

text

Verify Your Email
We sent a 6-digit code to user@company.com
[OTP input]
Didn't receive it? Resend Code
[Verify]

On submit: Call POST /tenant/auth/onboarding/verify-email. On success → setStep(4).
Resend: Call POST /tenant/auth/onboarding/resend-otp. Show 60s cooldown timer.
4.6 CompanyDetails.jsx (Step 4)

Fields: Company Name, Website URL.
Same layout as current Register.jsx step 4.
On submit: Call PUT /tenant/auth/onboarding/step with { step: 4, data: { tenantName, websiteUrl } }.
4.7 BusinessDetails.jsx (Step 5)

Fields: Phone, Team Size (dropdown), Use Case (textarea).
Same layout as current Register.jsx step 5.
On submit: Call PUT /tenant/auth/onboarding/step with { step: 5, data: { phone, companySize, useCase } }.
4.8 SelectPlan.jsx (Step 6)

Fields: Plan selection cards.
On submit: Call PUT /tenant/auth/onboarding/step with { step: 6, data: { planId } }.
Note: This may redirect to the existing /select-plan page or embed it inline. Coordinate with Asif on whether this step calls the onboarding API or the existing plan API.
4.9 CreateAgents.jsx (Step 7)

Fields: Dynamic list of agent forms (name, email, username, password).
Layout:

text

Create Your Team
Add your first team members (optional, you can do this later)
[Agent 1: Name, Email, Username, Password]
[+ Add Another Agent]
[Skip for Now]  [Finish Setup]

On submit: Call PUT /tenant/auth/onboarding/step with { step: 7, data: { agents: [...] } }.
4.10 SignupComplete.jsx (Step 8)

Layout: Success animation (same as current Register.jsx success state).
Behavior: 3-second countdown → navigate("/dashboard").
4.11 LoginPage.jsx

Key change: Single input field for "Email or Username". Auto-detect based on @.

Layout:

text

Login to your account
Email or Username [input]
Password [input with show/hide]
☐ Remember me    Forgot password?
[Login]
── or ──
[Google] [Facebook]
Don't have an account? Sign up

On submit: Call POST /tenant/auth/login with { identifier, password }.
Post-login routing:

JavaScript

if (user.requiresUsernameSetup) → navigate("/set-username")
else if (!user.onboardingCompleted) → navigate("/signup") // resume onboarding
else → navigate("/dashboard")

OAuth login: Call POST /tenant/auth/google-login or facebook-login. Same routing logic. If 404 → show "No account found, please sign up" error.
4.12 SetUsernamePage.jsx (Legacy Guard)

Purpose: Shown to legacy users who have no username. Blocks all other navigation.
Layout:

text

Choose a Username
We've updated our login system. Please pick a unique username to continue.
Username [input with availability check]
[Save & Continue]

On submit: Call PUT /tenant/auth/set-username. On success → redirect to normal flow (onboarding or dashboard).
5. Files to Update (Not Create)
5.1 src/api/auth.js

Replace all existing functions with new ones matching the API contracts above. Keep logout, refreshToken, forgotPassword, resetPassword — just update paths.
5.2 src/store/useAuthStore.js

Add to user state: username, requiresUsernameSetup, needsPassword.
Update login() to handle new response shape.
Update checkAuth() to handle legacy guard.
5.3 src/validations/auth.validation.js

JavaScript

export const loginSchema = z.object({
  identifier: z.string().min(1, "Email or username is required"),
  password: z.string().min(1, "Password is required"),
});

export const signupSchema = z.object({
  email: emailRule,
  password: passwordRule,
  agree: z.literal(true, { errorMap: () => ({ message: "You must agree to the terms" }) }),
});

export const profileSchema = z.object({
  firstName: z.string().min(1, "First name is required").max(50),
  lastName: z.string().min(1, "Last name is required").max(50),
  username: z.string().min(4, "Min 4 characters").max(30).regex(/^[a-z0-9_]+$/, "Lowercase, numbers, underscores only"),
});

5.4 src/routes/appRoutes.jsx

    Change /register → /signup pointing to SignupPage
    Move /login to point to Login/LoginPage.jsx
    Add /set-username route (protected)
    Update ProtectedRoute onboarding redirect: /register → /signup

5.5 src/routes/ProtectedRoute.jsx

Update onboarding check:

JavaScript

// Legacy guard
if (user?.requiresUsernameSetup && location.pathname !== "/set-username") {
  return <Navigate to="/set-username" replace />;
}

// Onboarding gate (hard)
if (user?.type === "TENANT" && !user?.onboardingCompleted) {
  if (location.pathname !== "/signup") {
    return <Navigate to="/signup" replace />;
  }
}

6. Files to Delete
File	Reason
src/pages/auth/Register.jsx	Replaced by Signup/SignupPage.jsx + comps
src/pages/auth/Login.jsx	Replaced by Login/LoginPage.jsx (moved into folder)
7. Implementation Order

    api/auth.js — new API functions (can be stubbed initially)
    validations/auth.validation.js — new schemas
    store/useAuthStore.js — update state shape
    Login/LoginPage.jsx + Login/comps/LoginForm.jsx
    Signup/SignupPage.jsx (shell only, renders step 1)
    Signup/comps/CreateAccount.jsx
    Signup/comps/CreatePassword.jsx
    Signup/comps/ProfileSetup.jsx (with UsernameInput logic)
    Signup/comps/EmailOTP.jsx
    Signup/comps/CompanyDetails.jsx
    Signup/comps/BusinessDetails.jsx
    Signup/comps/SelectPlan.jsx
    Signup/comps/CreateAgents.jsx
    Signup/comps/SignupComplete.jsx
    SetUsername/SetUsernamePage.jsx
    ForgotPassword/ + ResetPassword/ (refactor into folders)
    routes/appRoutes.jsx + routes/ProtectedRoute.jsx
    Delete old files
