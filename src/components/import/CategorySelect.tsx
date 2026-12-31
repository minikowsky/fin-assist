import { useState } from "react";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { DEFAULT_CATEGORIES } from "@/lib/categories";

const CATEGORY_GROUPS = [
  { label: "Wydatki", categories: DEFAULT_CATEGORIES.filter((category) => !category.special) },
  { label: "Specjalne", categories: DEFAULT_CATEGORIES.filter((category) => category.special) },
];

interface CategorySelectProps {
  title: string;
  value: string | null;
  onChange: (category: string) => void;
}

export function CategorySelect({ title, value, onChange }: CategorySelectProps) {
  const [open, setOpen] = useState(false);

  return (
    <Select value={value ?? ""} onValueChange={onChange} open={open} onOpenChange={setOpen}>
      <SelectTrigger size="sm" className="data-placeholder:text-foreground w-full" aria-label={`Kategoria: ${title}`}>
        <SelectValue placeholder="?">{value}</SelectValue>
      </SelectTrigger>
      {/* Radix renders the options of a closed select too; with up to 2000 rows that is tens of thousands of nodes. */}
      {open && (
        <SelectContent position="popper">
          {CATEGORY_GROUPS.map(({ label, categories }) => (
            <SelectGroup key={label}>
              <SelectLabel>{label}</SelectLabel>
              {categories.map(({ name }) => (
                <SelectItem key={name} value={name}>
                  {name}
                </SelectItem>
              ))}
            </SelectGroup>
          ))}
        </SelectContent>
      )}
    </Select>
  );
}
