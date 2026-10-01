// Inserts text at the caret (replacing any selection) in a controlled input,
// then puts focus back and the caret straight after the inserted text.
export function insertAtCursor(
  input: HTMLInputElement | HTMLTextAreaElement | null,
  value: string,
  text: string,
  setValue: (next: string) => void
) {
  const start = input?.selectionStart ?? value.length
  const end = input?.selectionEnd ?? value.length
  setValue(value.slice(0, start) + text + value.slice(end))

  const caret = start + text.length
  // Wait for React to write the new value before moving the caret.
  requestAnimationFrame(() => {
    if (!input) return
    input.focus()
    input.setSelectionRange(caret, caret)
  })
}
