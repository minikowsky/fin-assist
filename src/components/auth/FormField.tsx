import { useEffect, useRef, type ReactNode } from "react";
import { CircleAlert } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

interface FormFieldProps {
  id: string;
  name?: string;
  label: string;
  type?: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  autoComplete?: string;
  error?: string;
  hint?: ReactNode;
  icon: ReactNode;
  endContent?: ReactNode;
}

export function FormField({
  id,
  name,
  label,
  type = "text",
  value,
  onChange,
  placeholder,
  autoComplete,
  error,
  hint,
  icon,
  endContent,
}: FormFieldProps) {
  const errorId = `${id}-error`;
  const hintId = `${id}-hint`;
  const hintDescription = hint ? hintId : undefined;
  const inputRef = useRef<HTMLInputElement>(null);

  // Text entered before hydration is in the field but not in state, and the next render would wipe it.
  useEffect(() => {
    const typed = inputRef.current?.value;
    if (typed && typed !== value) onChange(typed);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only the value found at hydration matters
  }, []);

  return (
    <div>
      <Label htmlFor={id} className="mb-2">
        {label}
      </Label>
      <div className="relative">
        <span className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2">
          {icon}
        </span>
        <Input
          ref={inputRef}
          id={id}
          name={name ?? id}
          type={type}
          value={value}
          onChange={(e) => {
            onChange(e.target.value);
          }}
          placeholder={placeholder}
          autoComplete={autoComplete}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : hintDescription}
          className={cn("pl-9", endContent && "pr-9")}
        />
        {endContent}
      </div>
      {/* Always mounted, so a new error is announced even when focus is already on the field. */}
      <div aria-live="polite">
        {error ? (
          <p id={errorId} className="text-destructive mt-1 flex items-center gap-1 text-xs">
            <CircleAlert className="size-3 shrink-0" />
            {error}
          </p>
        ) : null}
      </div>
      {!error && hint ? <div id={hintId}>{hint}</div> : null}
    </div>
  );
}
