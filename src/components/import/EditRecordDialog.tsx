import { useState, type ReactNode, type SubmitEvent } from "react";
import { flushSync } from "react-dom";
import { CircleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { groszeToInput } from "@/lib/format";
import { validateRecordEdit, type RecordEditErrors, type RecordEditInput } from "@/lib/import/review-state";
import type { ImportedRecord, RecordEdit } from "@/types";

// Links a control to the error that `EditField` renders under it.
function errorProps(id: string, error?: string) {
  return { id, "aria-invalid": Boolean(error), "aria-describedby": error ? `${id}-error` : undefined };
}

interface EditFieldProps {
  id: string;
  label: string;
  error?: string;
  children: ReactNode;
}

function EditField({ id, label, error, children }: EditFieldProps) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {error && (
        <p id={`${id}-error`} className="text-destructive flex items-center gap-1 text-xs">
          <CircleAlert className="size-3 shrink-0" />
          {error}
        </p>
      )}
    </div>
  );
}

interface EditRecordFieldsProps {
  input: RecordEditInput;
  errors: RecordEditErrors;
  onChange: (field: keyof RecordEditInput, errorField: keyof RecordEditErrors, value: string) => void;
  // Only for pages that render the fields more than once.
  idPrefix?: string;
}

// Apart from the dialog, so the kitchen sink can show the field errors without opening it.
export function EditRecordFields({ input, errors, onChange, idPrefix = "" }: EditRecordFieldsProps) {
  const ids = {
    date: `${idPrefix}record-date`,
    title: `${idPrefix}record-title`,
    amount: `${idPrefix}record-amount`,
    details: `${idPrefix}record-details`,
  };

  return (
    <>
      <EditField id={ids.date} label="Data" error={errors.date}>
        <Input
          {...errorProps(ids.date, errors.date)}
          type="date"
          value={input.date}
          onChange={(event) => {
            onChange("date", "date", event.target.value);
          }}
        />
      </EditField>
      <EditField id={ids.title} label="Tytuł" error={errors.title}>
        <Input
          {...errorProps(ids.title, errors.title)}
          value={input.title}
          onChange={(event) => {
            onChange("title", "title", event.target.value);
          }}
        />
      </EditField>
      <EditField id={ids.amount} label="Kwota (PLN)" error={errors.amount}>
        <Input
          {...errorProps(ids.amount, errors.amount)}
          value={input.amountText}
          onChange={(event) => {
            onChange("amountText", "amount", event.target.value);
          }}
        />
      </EditField>
      <EditField id={ids.details} label="Szczegóły transakcji" error={errors.details}>
        <Textarea
          {...errorProps(ids.details, errors.details)}
          className="max-h-72 min-h-40 resize-y"
          value={input.details}
          onChange={(event) => {
            onChange("details", "details", event.target.value);
          }}
        />
      </EditField>
    </>
  );
}

interface EditRecordDialogProps {
  record: ImportedRecord;
  onSave: (edit: RecordEdit) => void;
  onCancel: () => void;
}

// Mounted only while a record is being edited, so its fields always start from that record.
export function EditRecordDialog({ record, onSave, onCancel }: EditRecordDialogProps) {
  const [input, setInput] = useState<RecordEditInput>({
    date: record.date,
    title: record.title,
    amountText: groszeToInput(record.amountGrosze),
    details: record.details,
  });
  const [errors, setErrors] = useState<RecordEditErrors>({});

  function change(field: keyof RecordEditInput, errorField: keyof RecordEditErrors, value: string) {
    setInput((prev) => ({ ...prev, [field]: value }));
    if (errors[errorField]) setErrors((prev) => ({ ...prev, [errorField]: undefined }));
  }

  function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = validateRecordEdit(input);
    // Render the errors first, so the field is already described by its error when it takes focus.
    flushSync(() => {
      setErrors(result.errors);
    });
    if (result.edit) onSave(result.edit);
    else event.currentTarget.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onCancel();
      }}
    >
      <DialogContent
        showCloseButton={false}
        onCloseAutoFocus={(event) => {
          // Radix returns focus to a DialogTrigger, and this dialog has none.
          event.preventDefault();
          document.getElementById(`edit-${record.id}`)?.focus();
        }}
      >
        <DialogHeader>
          <DialogTitle>Edytuj transakcję</DialogTitle>
          <DialogDescription>
            Numery mające 6 lub więcej cyfr w tytule i szczegółach transakcji zostaną zamaskowane przy zapisie.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <EditRecordFields input={input} errors={errors} onChange={change} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onCancel}>
              Anuluj
            </Button>
            <Button type="submit">Zapisz</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
