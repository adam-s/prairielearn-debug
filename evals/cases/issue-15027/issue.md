# "Restore original file" button clears contents when editing is disabled

## Details

When viewing a student's code in a `pl-file-editor` after an assessment has closed
and editing should be **disabled**, the "Restore original file" button is still
present. Clicking and confirming it resets the file back to the original contents.

This is not the intended behavior when editing is otherwise disabled — a read-only
view of a submission should not offer (or allow) restoring/overwriting the contents.

## Reproduce

1. Open a `pl-file-editor` in a state where editing is disabled (e.g. viewing a
   submission after the assessment is closed / the element is not editable).
2. Observe the "Restore original file" button is shown.
3. Click it and confirm.
4. The editor contents are reset to the original file.

## Expected

When the editor is not editable, there should be no way to restore/overwrite its
contents — the restore affordance should not be available in a read-only view.

## Actual

The restore button is shown and works even when editing is disabled, mutating the
displayed contents.
