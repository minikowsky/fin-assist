import type { ChangeEvent, Ref } from "react";
import { FileUp } from "lucide-react";
import { ServerError } from "@/components/auth/ServerError";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { importFileErrorMessage, type ImportFileError } from "@/lib/import/import-errors";

interface FilePickerProps {
  error: ImportFileError | null;
  pending: boolean;
  hasRecords: boolean;
  onFile: (file: File) => Promise<void>;
  onReset: () => void;
  inputRef?: Ref<HTMLInputElement>;
  // Only for pages that render the picker more than once.
  idPrefix?: string;
}

export function FilePicker({ error, pending, hasRecords, onFile, onReset, inputRef, idPrefix = "" }: FilePickerProps) {
  const inputId = `${idPrefix}bank-file`;
  const hintId = `${inputId}-hint`;
  const errorId = `${inputId}-error`;

  function handleChange(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    // Cleared, so choosing the same file again after an error fires another change event.
    input.value = "";
    if (file) void onFile(file);
  }

  function handleReset() {
    if (window.confirm("Wczytać inny plik? Zmiany w obecnym przeglądzie zostaną utracone.")) onReset();
  }

  if (hasRecords) {
    return (
      <Button type="button" variant="outline" onClick={handleReset}>
        <FileUp />
        Wczytaj inny plik
      </Button>
    );
  }

  return (
    <Card className="max-w-xl">
      <CardContent className="space-y-3">
        <Label htmlFor={inputId}>Plik CSV z historią rachunku (PKO BP)</Label>
        <Input
          ref={inputRef}
          id={inputId}
          type="file"
          accept=".csv,text/csv"
          onChange={handleChange}
          disabled={pending}
          aria-invalid={error !== null}
          aria-describedby={error ? `${hintId} ${errorId}` : hintId}
          className="cursor-pointer file:mr-3 file:cursor-pointer"
        />
        <div>
          <p id={hintId} className="text-muted-foreground text-sm">
            Plik jest odczytywany tylko w Twojej przeglądarce i nie jest nigdzie wysyłany.
          </p>
          {/* Both live regions stay mounted, so a message that appears in them is announced. */}
          <p role="status" className="text-sm not-empty:mt-3">
            {pending && "Wczytywanie pliku…"}
          </p>
          <div id={errorId} role="alert" className="not-empty:mt-3">
            <ServerError message={importFileErrorMessage(error)} />
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
