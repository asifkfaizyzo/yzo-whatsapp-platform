# SudoReply (`admin-web`) — Modal & Sub-Tab UI Design System Blueprint

> **Reference Gold Standards:**
>
> - `admin-web/src/pages/Tenants/comps/modals/CreateTenantModal.jsx`
> - `admin-web/src/pages/Tenants/comps/modals/tenant-detail/TenantDetailModal.jsx`
> - `admin-web/src/pages/Tenants/comps/modals/tenant-detail/subscription/TenantSubscriptionTab.jsx`
> - `admin-web/src/pages/Tenants/comps/modals/tenant-detail/details/tabs/TenantOverviewTab.jsx`

---

## 1. Non-Negotiable Golden Rules

1. **Zero Content or Feature Reduction:** Never remove fields, helper texts, badges, validation rules, or action buttons. Keep 100% of existing props, state, API calls, and business logic intact.
2. **Preserve the Existing Icon Library:**
   - If a file uses **FontAwesome** (`@fortawesome/react-fontawesome` / `@fortawesome/free-solid-svg-icons`), **KEEP FontAwesome**. Do **NOT** replace it with `lucide-react`.
   - If a file already uses `lucide-react` (like `CreateTenantModal.jsx`), keep `lucide-react`.
3. **Preserve File Header Comments:** Never remove top-of-file path comments such as `// admin-web/src/... (do not remove this comment)`.
4. **Always Use `StyledSelect`:** Replace any native `<select>` elements with the project's `StyledSelect` component (`components/common/StyledSelect`) with `highlightActive={false}`.
5. **Contextual Outer Header Navigation:** Sub-navigation tabs belong in the modal header's Recessed Pill Dock (not nested inside the scrollable canvas body) so modal header height stays locked and never jumps.

---

## 2. Color Palette & Surface Hierarchy

| Token / Role              | Value / Tailwind Class                                                       | Usage                                                                  |
| :------------------------ | :--------------------------------------------------------------------------- | :--------------------------------------------------------------------- |
| **Primary Brand**         | `#125FE2` (`bg-[#125FE2]`, `text-[#125FE2]`, `border-[#125FE2]`)             | Active tab pills, primary buttons, brand icon boxes, input focus rings |
| **Brand Tint Surface**    | `bg-[#125FE2]/[0.06]` or `bg-[#125FE2]/10`                                   | Selected choice cards, subtle brand buttons, icon containers           |
| **Modal Header & Footer** | `bg-white`                                                                   | Clean white framing at top and bottom of modal                         |
| **Modal Scroll Canvas**   | `bg-[#F8FAFC]`                                                               | Recessed slate-tinted canvas behind white content cards                |
| **Inner Content Card**    | `bg-white border border-slate-200/80 shadow-[0_1px_3px_rgba(15,23,42,0.03)]` | Primary grouping containers inside the `#F8FAFC` canvas                |
| **Inner Data Tile**       | `bg-[#F8FAFC] border border-slate-200/60`                                    | Read-only key/value tiles inside a white content card                  |
| **Recessed Tab Dock**     | `bg-[#F4F7FB] border border-slate-200/70`                                    | Container track for sliding `framer-motion` tab pills                  |

---

## 3. Modal Shell, Backdrop & Animations (`framer-motion`)

Every modal must wrap its open state in `<AnimatePresence>` with a blurred backdrop and a spring-eased dialog container.

```jsx
import { motion, AnimatePresence } from "framer-motion";

<AnimatePresence>
  {isOpen && (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4"
      onClick={handleClose}
    >
      {/* 1. Blurred Backdrop */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.15 }}
        className="fixed inset-0 bg-slate-900/40 backdrop-blur-[2px]"
      />

      {/* 2. Modal Dialog Box */}
      <motion.div
        initial={{ opacity: 0, scale: 0.97, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.97, y: 10 }}
        transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
        className="relative z-10 bg-white rounded-2xl border border-slate-200/80 shadow-[0_24px_60px_-15px_rgba(15,23,42,0.18)] w-full max-w-2xl max-h-[90vh] shrink-0 flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header -> Optional Sub-Nav Dock -> Scrollable Body -> Footer */}
      </motion.div>
    </div>
  )}
</AnimatePresence>;
```

### Dialog Width Variants:

- **Small / Confirmation Modal** (`BlockReasonModal`, `DeleteTenantModal`): `max-w-md` or `max-w-lg`
- **Medium / Form Modal** (`CreateTenantModal`, `AddOnFormModal`, `PlanFormModal`): `max-w-xl` or `max-w-2xl`
- **Large Workspace / Detail Modal** (`TenantDetailModal`): `max-w-6xl h-[90vh] max-h-[900px]`

### Scrollable Body Container:

Always use `[scrollbar-gutter:stable]` and `bg-[#F8FAFC]` so switching tabs never causes horizontal layout shift:

```jsx
<div className="flex-1 min-h-0 overflow-y-scroll [scrollbar-gutter:stable] p-5 sm:p-6 bg-[#F8FAFC]">
  {/* Tab or Form Content */}
</div>
```

---

## 4. Modal Header Pattern

```jsx
<div className="px-6 pt-5 pb-4 bg-white flex items-start justify-between gap-4 shrink-0">
  <div className="flex items-center gap-3 min-w-0">
    {/* Icon / Avatar Box */}
    <div className="w-10 h-10 rounded-xl bg-[#125FE2]/10 border border-[#125FE2]/20 text-[#125FE2] flex items-center justify-center font-bold text-sm shrink-0">
      <FontAwesomeIcon icon={faBuilding} className="text-sm" />
    </div>

    <div className="min-w-0">
      <div className="flex items-center gap-2 flex-wrap">
        <h2 className="text-base font-bold text-slate-900 tracking-tight truncate">
          Modal Title Here
        </h2>
        {/* Optional Badges */}
      </div>
      <p className="text-xs text-slate-500 mt-0.5">
        Concise subtitle or metadata description.
      </p>
    </div>
  </div>

  {/* Right Header Controls (Refresh / Close) */}
  <div className="flex items-center gap-2 shrink-0">
    <button
      type="button"
      onClick={onClose}
      className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors shrink-0 disabled:opacity-40"
      aria-label="Close modal"
    >
      <FontAwesomeIcon icon={faTimes} className="text-sm" />
    </button>
  </div>
</div>
```

### Header Icon Box Semantic Tones:

- **Brand / Default:** `bg-[#125FE2]/10 border-[#125FE2]/20 text-[#125FE2]`
- **Success / Restore / Unblock:** `bg-emerald-50 border-emerald-200/80 text-emerald-600`
- **Warning / Grace / Amber:** `bg-amber-50 border-amber-200/80 text-amber-600`
- **Danger / Block / Delete:** `bg-rose-50 border-rose-200/80 text-rose-600`

---

## 5. Recessed Pill Dock (Tabs, Steppers & Mode Switchers)

Never use plain underline tabs. Always use the **Recessed Pill Dock** with a sliding `motion.div` background pill (`layoutId`).

```jsx
<div className="px-6 pb-3 bg-white border-b border-slate-200/80 shrink-0">
  <div className="flex items-center justify-between gap-3">
    <div className="flex items-center gap-1 p-1 rounded-xl bg-[#F4F7FB] border border-slate-200/70 overflow-x-auto no-scrollbar min-w-0">
      {TABS.map((tab) => {
        const isActive = activeTab === tab.key;
        return (
          <button
            key={tab.key}
            type="button"
            onClick={() => setActiveTab(tab.key)}
            className={`relative py-1.5 px-3 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-2 whitespace-nowrap transition-colors focus:outline-none ${
              isActive
                ? "text-white"
                : "text-slate-500 hover:text-slate-800 hover:bg-white/60"
            }`}
          >
            {isActive && (
              <motion.div
                layoutId="uniqueModalTabPillId"
                transition={{
                  type: "spring",
                  stiffness: 420,
                  damping: 32,
                }}
                className="absolute inset-0 bg-[#125FE2] rounded-lg shadow-xs"
              />
            )}
            <FontAwesomeIcon
              icon={tab.icon}
              className="relative z-10 text-[11px] shrink-0"
            />
            <span className="relative z-10">{tab.label}</span>
          </button>
        );
      })}
    </div>
  </div>
</div>
```

### Tab View Content Transition:

Wrap tab content inside the scrollable body with a subtle vertical fade:

```jsx
<motion.div
  key={activeTab}
  initial={{ opacity: 0, y: 4 }}
  animate={{ opacity: 1, y: 0 }}
  transition={{ duration: 0.15 }}
>
  {/* Active Tab Component */}
</motion.div>
```

---

## 6. "Card-in-Canvas" Layout & Data Tiles

Inside the `bg-[#F8FAFC]` modal body, group related content into white cards (`CARD_SHELL`), and place read-only key-value items into subtle slate tiles (`TILE_SHELL`).

### Standard Shell Constants:

```jsx
const CARD_SHELL =
  "bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 space-y-3.5 shadow-[0_1px_3px_rgba(15,23,42,0.03)]";

const TILE_SHELL =
  "flex flex-col gap-1 p-3 rounded-xl bg-[#F8FAFC] border border-slate-200/60";

const LABEL_SHELL =
  "text-[11px] font-medium text-slate-500 flex items-center gap-1.5";
```

### Card Section Header Pattern:

Avoid harsh all-caps gray headers. Use crisp `text-xs font-semibold text-slate-800` with a brand-colored icon and an optional right-aligned meta label:

```jsx
<div className="flex items-center justify-between gap-2">
  <h4 className="text-xs font-semibold text-slate-800 flex items-center gap-2">
    <FontAwesomeIcon icon={faShieldAlt} className="text-xs text-[#125FE2]" />
    <span>Section Title</span>
  </h4>
  <span className="text-[11px] text-slate-400">Optional right note</span>
</div>
```

### Compact Metric / Usage Strip (Single-Row Baseline):

For top-of-tab KPI/usage counters that shouldn't hog vertical space:

```jsx
<div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-2">
  {items.map((item) => (
    <div
      key={item.label}
      className="px-3 py-2.5 rounded-xl bg-white border border-slate-200/80 shadow-[0_1px_3px_rgba(15,23,42,0.03)] flex flex-col justify-between gap-1.5"
    >
      <div className="flex items-center justify-between gap-1.5">
        <span className="text-[11px] font-medium text-slate-500 truncate">
          {item.label}
        </span>
        <div className="w-6 h-6 rounded-lg bg-[#125FE2]/10 border border-[#125FE2]/20 text-[#125FE2] flex items-center justify-center shrink-0">
          <FontAwesomeIcon icon={item.icon} className="text-[10px]" />
        </div>
      </div>
      <div className="flex items-baseline gap-1.5 min-w-0">
        <span className="text-lg font-bold text-slate-900 leading-none tnum shrink-0">
          {item.value.toLocaleString()}
        </span>
        <span className="text-[10px] text-slate-400 truncate" title={item.sub}>
          {item.sub}
        </span>
      </div>
    </div>
  ))}
</div>
```

---

## 7. Typography & Number Rules

- **Tabular Numbers (`tnum`):** Always add `tnum` to prices, counts, dates, phone numbers, durations, and IDs.
- **Monospace (`font-mono`):** Always add `font-mono` to company codes (`ACME01`), usernames (`@acme`), API keys, verdict codes, and preset day chips (`+30d`).
- **Labels:** Use `text-xs font-medium text-slate-700 mb-1.5` for form field labels, and `text-[11px] font-medium text-slate-500` for read-only tile labels.
- **Required / Optional Markers:**
  - Required: `<span className="text-rose-500">*</span>`
  - Optional: `<span className="text-slate-400 font-normal">(Optional)</span>`

---

## 8. Form Controls & Interactive Inputs

### D. `StyledDateFilter` Calendar & DateTime Picker

Always use the project's centralized `StyledDateFilter` component (`components/common/StyledDateFilter`) whenever an input requires picking a calendar date or datetime (e.g. grace period extension, subscription period overrides, audit log ranges). **Never use native `<input type="date">` or `<input type="datetime-local">`**.

#### Key Props & Features:

- **Portal Rendering:** Renders into `document.body` via React Portal with automatic upward/downward viewport collision detection.
- **`enableTime` (Boolean):** Enables an integrated 12-hour (AM/PM) time picker with native `T` separator emission (`YYYY-MM-DDTHH:mm`).
- **Min/Max Constraints:** Supports `minDate` and `maxDate` boundaries with disabled visual states.
- **Active Clear Button:** Automatically displays a clear (`X`) button when a date is selected.

#### 1. Standard Date Picker (Date Only)

```jsx
import StyledDateFilter from "components/common/StyledDateFilter"; // adjust relative path

<StyledDateFilter
  label="Target Effective Date"
  date={selectedDate}
  setDate={setSelectedDate}
  minDate={new Date().toLocaleDateString("en-CA")}
  placeholder="Select effective date..."
/>;
```

### 2. DateTime Picker (Date + Time)

```jsx
<StyledDateFilter
  label="Grace Window Expiry"
  date={graceEndsAt}
  setDate={setGraceEndsAt}
  enableTime={true}
  defaultTime="23:59"
  minDate={new Date().toLocaleDateString("en-CA")}
  placeholder="Select date and time..."
/>
```

### A. Standard Text Input (with or without Left Icon)

```jsx
<div>
  <label className="block text-xs font-medium text-slate-700 mb-1.5">
    Field Label <span className="text-rose-500">*</span>
  </label>
  <div className="relative">
    {/* Optional Left Icon */}
    <FontAwesomeIcon
      icon={faEnvelope}
      className="text-xs text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
    />
    <input
      type="text"
      value={value}
      onChange={(e) => setValue(e.target.value)}
      placeholder="Placeholder..."
      className="w-full h-10 pl-9 pr-3.5 text-sm bg-white border border-slate-200/80 rounded-xl text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-3 focus:ring-[#125FE2]/12 focus:border-[#125FE2] transition-all disabled:opacity-60"
    />
  </div>
</div>
```

_(Note: Use `px-3.5` instead of `pl-9 pr-3.5` when there is no left icon)._

### B. Standard Textarea

```jsx
<textarea
  rows={2}
  value={value}
  onChange={(e) => setValue(e.target.value)}
  placeholder="Enter details..."
  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-200/80 rounded-xl text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-3 focus:ring-[#125FE2]/12 focus:border-[#125FE2] transition-all resize-none leading-relaxed"
/>
```

### C. `StyledSelect` Dropdown

```jsx
import StyledSelect from "components/common/StyledSelect"; // adjust relative path

<StyledSelect
  label="Billing Cycle"
  highlightActive={false}
  value={billingCycle}
  onChange={(val) => setBillingCycle(val)}
  options={BILLING_CYCLE_OPTIONS}
  placeholder="Select billing cycle..."
/>;
```

### D. Two-Way Segmented Choice Buttons

```jsx
<div className="grid grid-cols-2 gap-2.5">
  {OPTIONS.map((opt) => {
    const isSelected = selected === opt.key;
    return (
      <button
        key={opt.key}
        type="button"
        onClick={() => setSelected(opt.key)}
        className={`h-10 px-3.5 rounded-xl border text-xs font-semibold text-left transition-all flex items-center justify-between ${
          isSelected
            ? "border-[#125FE2] bg-[#125FE2]/[0.06] text-[#125FE2]"
            : "border-slate-200/80 bg-[#F8FAFC] text-slate-600 hover:bg-slate-100/70"
        }`}
      >
        <span className="truncate">{opt.label}</span>
        {isSelected && (
          <FontAwesomeIcon
            icon={faCheck}
            className="text-[11px] shrink-0 ml-1.5"
          />
        )}
      </button>
    );
  })}
</div>
```

### E. Quick-Pick Preset Chips (`+7d`, `+30d`, Code Suggestions)

```jsx
<button
  type="button"
  onClick={() => setDays(preset)}
  className={`h-10 px-3 rounded-xl text-xs font-mono font-semibold border transition-colors tnum ${
    days === preset
      ? "bg-[#125FE2]/10 text-[#125FE2] border-[#125FE2]/40"
      : "bg-white text-slate-700 border-slate-200 hover:border-slate-300 hover:bg-slate-100/60"
  }`}
>
  +{preset}d
</button>
```

### F. Toggle / Checkbox Row

```jsx
<label className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#F8FAFC] border border-slate-200/70 cursor-pointer select-none hover:border-slate-300/80 transition-colors">
  <div>
    <div className="text-xs font-semibold text-slate-800">Toggle Title</div>
    <div className="text-[11px] text-slate-500 mt-0.5">
      Helper description text
    </div>
  </div>
  <input
    type="checkbox"
    checked={checked}
    onChange={(e) => setChecked(e.target.checked)}
    className="w-4 h-4 rounded border-slate-300 text-[#125FE2] focus:ring-[#125FE2] shrink-0"
  />
</label>
```

---

## 9. Animated Inline Action & Confirmation Drawers

When an action (like Assign Plan, Block Account, Delete Tenant, or Override Limit) opens an inline panel inside a tab, wrap it in `<AnimatePresence mode="wait">`:

```jsx
<AnimatePresence mode="wait">
  {activePanel && (
    <motion.div
      key={activePanel}
      initial={{ opacity: 0, y: -6, scale: 0.99 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -6, scale: 0.99 }}
      transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
      className="p-4 sm:p-5 rounded-2xl bg-white border border-slate-200/80 ring-2 ring-[#125FE2]/10 shadow-[0_12px_32px_-12px_rgba(15,23,42,0.08)] space-y-4"
    >
      {/* Drawer Content */}
    </motion.div>
  )}
</AnimatePresence>
```

- For **Amber Warning Confirmations** (e.g. Block Account): `p-4 rounded-2xl border border-amber-200/90 bg-amber-50/70 space-y-3`
- For **Rose Danger Confirmations** (e.g. Delete Organization): `p-4 rounded-2xl border border-rose-200/90 bg-rose-50/70 space-y-3`

---

## 10. Alerts & Feedback Banners

```jsx
const FEEDBACK_TONES = {
  success: {
    wrap: "bg-emerald-50/90 border-emerald-200/80 text-emerald-800",
    iconColor: "text-emerald-600",
  },
  error: {
    wrap: "bg-rose-50 border-rose-200/80 text-rose-700",
    iconColor: "text-rose-600",
  },
  warning: {
    wrap: "bg-amber-50/90 border-amber-200/80 text-amber-900",
    iconColor: "text-amber-600",
  },
  info: {
    wrap: "bg-[#125FE2]/[0.06] border-[#125FE2]/25 text-slate-800",
    iconColor: "text-[#125FE2]",
  },
};
```

---

## 11. Modal Footer & Button Hierarchy

```jsx
<div className="px-6 py-3.5 border-t border-slate-200/80 bg-white flex items-center justify-between gap-3 shrink-0">
  {/* Left Button (Cancel / Back) */}
  <button
    type="button"
    onClick={onClose}
    disabled={submitting}
    className="btn-secondary h-9 px-4 text-xs rounded-xl inline-flex items-center gap-1.5 disabled:opacity-50"
  >
    Cancel
  </button>

  {/* Right Primary Action */}
  <button
    type="submit"
    disabled={submitting}
    className="btn-primary h-9 px-5 text-xs rounded-xl inline-flex items-center gap-2 disabled:opacity-50"
  >
    <FontAwesomeIcon
      icon={submitting ? faSyncAlt : faCheckCircle}
      className={`text-xs ${submitting ? "animate-spin" : ""}`}
    />
    <span>{submitting ? "Saving..." : "Save Changes"}</span>
  </button>
</div>
```

### Additional Button Variants:

- **Subtle Brand Action Button** (e.g., `Edit Profile`, `Add Override`):
  `h-8 px-3 rounded-xl border border-[#125FE2]/25 bg-[#125FE2]/[0.08] hover:bg-[#125FE2]/[0.14] text-[#125FE2] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors`
- **Danger Primary Button** (e.g., `Permanently Delete`, `Confirm Block`):
  `h-9 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors disabled:opacity-50`
- **Amber Primary Button** (e.g., `Block Account`):
  `h-9 px-4 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors disabled:opacity-50`

---

## 12. Copy-Paste Prompt for Future AI Sessions

Whenever you open a new chat to refactor another modal or tab, paste this prompt along with the style guide above:

> **Prompt:**
> "Refactor the attached SudoReply `admin-web` modal/tab component to strictly follow the **SudoReply Modal & Sub-Tab UI Design System Blueprint** above.
>
> 1. Do NOT reduce any content, fields, badges, or features.
> 2. Keep 100% of existing props, state, validation, API calls, and layout structure intact.
> 3. Keep the existing icon library used by the file (do NOT replace FontAwesome with Lucide).
> 4. Preserve the top-of-file path comment.
> 5. Replace any native `<select>` with `StyledSelect` (`highlightActive={false}`).
> 6. Use the Recessed Pill Dock (`bg-[#F4F7FB]`) with `framer-motion` `layoutId` for any tab bars or mode switchers.
> 7. Provide the complete replacement file (or exact Find and Replace blocks)."




