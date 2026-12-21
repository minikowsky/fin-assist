// S-02's category list. S-06 later seeds each user's own list from it. `?` (no category yet) is not a category.
// Special categories are not spending: income, refunds and transfers between the user's own accounts.
export const DEFAULT_CATEGORIES: readonly { name: string; special: boolean }[] = [
  { name: "Spożywcze", special: false },
  { name: "Restauracje i jedzenie na mieście", special: false },
  { name: "Transport", special: false },
  { name: "Mieszkanie i rachunki", special: false },
  { name: "Zdrowie", special: false },
  { name: "Ubrania", special: false },
  { name: "Dom i wyposażenie", special: false },
  { name: "Rozrywka i hobby", special: false },
  { name: "Podróże", special: false },
  { name: "Edukacja", special: false },
  { name: "Podatki i opłaty", special: false },
  { name: "Kredyty", special: false },
  { name: "Inne", special: false },
  { name: "Przychód", special: true },
  { name: "Zwrot", special: true },
  { name: "Przelew własny", special: true },
];
