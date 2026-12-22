import type { ChangeEvent } from "react";
import { FileUp } from "lucide-react";
import { ServerError } from "@/components/auth/ServerError";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { importFileErrorMessage, type ImportFileError } from "@/lib/import/import-errors";

interface FilePickerProps {
  error: ImportFileError | null;
  hasRecords: boolean;
  onFile: (file: File) => Promise<void>;
  onReset: () => void;
}

export function FilePicker({ error, hasRecords, onFile, onReset }: FilePickerProps) {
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
    <div className="max-w-xl space-y-3 rounded-2xl border border-white/10 bg-white/10 p-6 backdrop-blur-xl">
      <Label htmlFor="bank-file">Plik CSV z historią rachunku (PKO BP)</Label>
      <Input
        id="bank-file"
        type="file"
        accept=".csv,text/csv"
        onChange={handleChange}
        aria-describedby="bank-file-hint"
        className="cursor-pointer file:mr-3 file:cursor-pointer"
      />
      <p id="bank-file-hint" className="text-sm text-blue-100/60">
        Plik jest odczytywany tylko w Twojej przeglądarce i nie jest nigdzie wysyłany.
      </p>
      <div role="alert">
        <ServerError message={importFileErrorMessage(error)} />
      </div>
    </div>
  );
}
