# Course owner can't change their own instance role

## Details

A **course owner** cannot change their *own* course-instance role on the course staff
page — for example, to grant themselves student-data editing permission. The instance-role
cell for the owner's own row is **disabled** (greyed out, not clickable).

It looks like only system administrators are allowed to change their own instance role; a
course owner is not. But a course owner managing their own course should be able to change
their own instance role.

## Reproduce

1. As a **course owner** (not a system administrator), open the course's **Staff** admin page.
2. Find your own row and try to change your **course-instance role**.
3. The instance-role cell is disabled — you can't change it.

## Expected

A course owner can change their own course-instance role (the cell is editable for their own row).

## Actual

The cell is disabled for the owner's own row; only a system administrator can change it.
