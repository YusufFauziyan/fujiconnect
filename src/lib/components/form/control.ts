/** Shared look of text fields, select triggers and the date picker (bordered, primary focus ring). */
export const controlCls =
	'w-full rounded-lg border border-input bg-card text-sm text-foreground transition-colors placeholder:text-muted-foreground/80 ' +
	'focus-visible:border-primary focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/20 disabled:cursor-not-allowed disabled:opacity-60 ' +
	'aria-invalid:border-destructive aria-invalid:focus-visible:ring-destructive/20';

/** Popup panel shared by Select and DatePicker (add the matching transform-origin class). */
export const popupCls =
	'z-50 rounded-xl border border-border bg-popover text-popover-foreground shadow-xl outline-none ' +
	'data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 ' +
	'data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95';
