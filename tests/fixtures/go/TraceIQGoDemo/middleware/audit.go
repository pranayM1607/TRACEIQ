package middleware

import (
	"log"
	"time"

	"github.com/gin-gonic/gin"
)

// Comment trap that MUST NOT be extracted:
// type CommentFakeMiddleware struct{}
// func FakeSecretRoute() { http.Get("https://ignored-go-comment-trap.local/secret") }

func RequestAuditMiddleware() gin.HandlerFunc {
	return func(c *gin.Context) {
		start := time.Now()
		c.Next()
		log.Printf("%s %s (%v)", c.Request.Method, c.Request.URL.Path, time.Since(start))
	}
}

func AuthGuardMiddleware() gin.HandlerFunc {
	return func(c *gin.Context) {
		c.Next()
	}
}
