package admin

import (
	"errors"
	"time"
)

var (
	ErrNotFound   = errors.New("akun pengguna tidak ditemukan")
	ErrValidation = errors.New("permintaan tidak valid")
)

type AdminStatsSummary struct {
	TotalUsers           int `json:"total_users" example:"4"`
	ActiveUsers          int `json:"active_users" example:"3"`
	SuspendedUsers       int `json:"suspended_users" example:"1"`
	TotalDistributions   int `json:"total_distributions" example:"4"`
	ZeroRetentionCount   int `json:"zero_retention_count" example:"1"`
	VaultCount           int `json:"vault_count" example:"3"`
	ActiveLinks          int `json:"active_links" example:"1"`
	LockedLinks          int `json:"locked_links" example:"1"`
	RevokedLinks         int `json:"revoked_links" example:"1"`
	FailedPinEvents      int `json:"failed_pin_events" example:"2"`
	BlockedAdminAttempts int `json:"blocked_admin_attempts" example:"1"`
}

type DailyStatPoint struct {
	Date             string `json:"date" example:"2026-12-24"`
	ControlledLinks  int    `json:"controlled_links" example:"3"`
	ProtectedExports int    `json:"protected_exports" example:"1"`
	Total            int    `json:"total" example:"4"`
	SecurityAlerts   int    `json:"security_alerts" example:"2"`
}

type ModeRatio struct {
	ZeroRetentionPct float64 `json:"zero_retention_pct" example:"25"`
	VaultPct         float64 `json:"vault_pct" example:"75"`
}

type AdminStatsResponse struct {
	Summary     AdminStatsSummary `json:"summary"`
	ModeRatio   ModeRatio         `json:"mode_ratio"`
	DailySeries []DailyStatPoint  `json:"daily_series"`
}

type AdminUserItem struct {
	ID                string    `json:"id"`
	Email             string    `json:"email" example:"dina@mail.id"`
	FullName          string    `json:"full_name" example:"Dina Kartika"`
	Role              string    `json:"role" example:"owner"`
	IsSuspended       bool      `json:"is_suspended" example:"false"`
	Status            string    `json:"status" example:"active"`
	DistributionCount int       `json:"distribution_count" example:"4"`
	CreatedAt         time.Time `json:"created_at"`
}

type PaginationMeta struct {
	Page       int `json:"page" example:"1"`
	Limit      int `json:"limit" example:"20"`
	Total      int `json:"total" example:"4"`
	TotalPages int `json:"total_pages" example:"1"`
}

type AdminUsersResponse struct {
	Items      []AdminUserItem `json:"items"`
	Pagination PaginationMeta  `json:"pagination"`
}

type UpdateUserStatusRequest struct {
	IsSuspended bool `json:"is_suspended" example:"true"`
}

type UpdateUserStatusResponse struct {
	User            AdminUserItem `json:"user"`
	SessionsRevoked int64         `json:"sessions_revoked" example:"1"`
}

type AuditLogItem struct {
	ID          string    `json:"id"`
	ActorRole   string    `json:"actor_role" example:"security_admin"`
	Action      string    `json:"action" example:"admin_doc_access_blocked"`
	TargetType  string    `json:"target_type" example:"document"`
	TargetID    string    `json:"target_id" example:"vault"`
	Severity    string    `json:"severity" example:"blocked"`
	SummaryText string    `json:"summary_text"`
	IPMasked    string    `json:"ip_masked" example:"182.1.xxx.44"`
	CreatedAt   time.Time `json:"created_at"`
}

type SeverityCounts struct {
	All      int `json:"all" example:"4"`
	Blocked  int `json:"blocked" example:"1"`
	Critical int `json:"critical" example:"1"`
	Warning  int `json:"warning" example:"1"`
	Info     int `json:"info" example:"1"`
}

type AdminAuditLogsResponse struct {
	Items          []AuditLogItem `json:"items"`
	Pagination     PaginationMeta `json:"pagination"`
	SeverityCounts SeverityCounts `json:"severity_counts"`
}

