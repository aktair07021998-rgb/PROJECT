// Централізований польський словник першого прототипу.
export const pl = {
  title: 'Edytor tekstu', document: 'Treść dokumentu', untitled: 'Nowy dokument',
  name: 'Nazwa dokumentu', new: 'Nowy', open: 'Otwórz TXT', save: 'Pobierz TXT',
  font: 'Czcionka', size: 'Rozmiar', color: 'Kolor tekstu', highlight: 'Kolor tła tekstu',
  bold: 'Pogrubienie', italic: 'Kursywa', underline: 'Podkreślenie', undo: 'Cofnij', redo: 'Ponów',
  left: 'Do lewej', center: 'Wyśrodkuj', right: 'Do prawej', justify: 'Wyjustuj',
  bullet: 'Lista punktowana', ordered: 'Lista numerowana', alignment: 'Wyrównanie',
  warning: 'Wersja próbna • Brak automatycznego zapisu. Nie używaj ważnych dokumentów.',
  unsaved: 'Zmiany nie są zapisywane automatycznie.', ready: 'Gotowy do pisania.',
  replace: 'Bieżący dokument może zawierać niezapisane zmiany. Czy go zastąpić?',
  exportWarning: 'TXT zapisuje tylko tekst, bez formatowania. Kontynuować?',
  exported: 'Przekazano plik TXT do pobrania. Formatowanie nie zostało zapisane.',
  openError: 'Nie udało się otworzyć pliku TXT.', startupError: 'Nie udało się uruchomić edytora.',
  tooLarge: 'Plik jest za duży dla wersji próbnej (maks. 1 MB).',
  applyColor: 'Zastosuj', invalidColor: 'Wpisz poprawny kolor HEX, np. #1855BA.', noColor: 'Brak koloru', noBackground: 'Brak tła (domyślne)', defaultColor: 'Kolor domyślny',
  contrastHint: 'Pokazujemy tła czytelne z bieżącym kolorem tekstu.', noMatchingBackground: 'Brak pasujących kolorów. Zmień kolor tekstu lub wybierz brak tła.', lowContrast: 'Ten kolor tła jest zbyt podobny do tekstu lub strony.',
  clearHighlight: 'Usuń kolor tła tekstu', fontDefault: 'Domyślna', fontSizeDefault: 'Domyślny',
} as const
