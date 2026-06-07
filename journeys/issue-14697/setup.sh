#!/usr/bin/env bash
set -euo pipefail
# No seeding needed: exampleCourse (course_instance 1) + a nonexistent assessment id on
# an instructor route exercises selectAndAuthzAssessment's row===null path directly.
echo "setup: none needed for #14697"
