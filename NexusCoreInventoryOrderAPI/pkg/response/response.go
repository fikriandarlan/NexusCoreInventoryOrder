package response

import (
"encoding/json"
"net/http"
)

type APIResponse struct {
Success bool        `json:"success"`
Message string      `json:"message"`
Data    interface{} `json:"data,omitempty"`
Error   interface{} `json:"error,omitempty"`
}

func JSON(w http.ResponseWriter, statusCode int, success bool, message string, data interface{}, err interface{}) {
w.Header().Set("Content-Type", "application/json")
w.WriteHeader(statusCode)
_ = json.NewEncoder(w).Encode(APIResponse{
Success: success,
Message: message,
Data:    data,
Error:   err,
})
}

func Success(w http.ResponseWriter, statusCode int, message string, data interface{}) {
JSON(w, statusCode, true, message, data, nil)
}

func Error(w http.ResponseWriter, statusCode int, message string, err interface{}) {
JSON(w, statusCode, false, message, nil, err)
}
