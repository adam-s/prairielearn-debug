# Incorrect question number on the manual grading instance question page

## Details

In an instructor's **manual grading** flow there are two related pages:

- The **assessment-question** manual grading page (the list of all student instances of one
  question) shows that question's number in its heading — and this number is **correct**.
- Clicking through from there into a **specific instance question** (one student's submission)
  shows the question number again in the page heading/breadcrumb — but here it is a
  **different, incorrect** number.

The two pages disagree: the instance-question page shows the wrong question number, while the
assessment-question page it was reached from shows the right one.

## Reproduce

1. As an instructor, open an assessment's **Manual Grading** page.
2. Choose a question to grade — note the question number shown for it (this one is correct).
3. Click into one student's **instance** of that question.
4. The question number in the instance page's heading/breadcrumb differs from — and is wrong
   compared to — the number on the page you just came from.

## Expected

The instance-question page shows the **same** (correct) question number as the
assessment-question manual grading page it was opened from.

## Actual

The instance-question page shows a different, incorrect question number.
