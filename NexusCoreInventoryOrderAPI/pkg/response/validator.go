package response

import (
"fmt"

"github.com/go-playground/validator/v10"
)

func FormatValidationErrors(err error) map[string]string {
errs := make(map[string]string)
if validationErrors, ok := err.(validator.ValidationErrors); ok {
for _, fieldErr := range validationErrors {
errs[fieldErr.Field()] = fmt.Sprintf("failed on '%s' tag", fieldErr.Tag())
}
}
return errs
}
