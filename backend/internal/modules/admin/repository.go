package admin

import (
	"context"
	"errors"
	"fmt"
	"math"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type Repository struct {
	pool *pgxpool.Pool
}

func NewRepository(pool *pgxpool.Pool) *Repository {
	return &Repository{pool: pool}
}

func (r *Repository) GetStats(ctx context.Context) (AdminStatsResponse, error) {
	var summary AdminStatsSummary

	// 1. User counts
	if err := r.pool.QueryRow(ctx, `
		SELECT
			COUNT(*),
			COUNT(*) FILTER (WHERE NOT is_suspended),
			COUNT(*) FILTER (WHERE is_suspended)
		FROM users
	`).Scan(&summary.TotalUsers, &summary.ActiveUsers, &summary.SuspendedUsers); err != nil {
		return AdminStatsResponse{}, fmt.Errorf("query user stats: %w", err)
	}

	// 2. Distribution & derived link status counts (aggregate only, zero document content)
	if err := r.pool.QueryRow(ctx, `
		SELECT
			COUNT(*),
			COUNT(*) FILTER (WHERE d.mode = 'protected_export'),
			COUNT(*) FILTER (WHERE d.mode = 'controlled_link'),
			COUNT(*) FILTER (
				WHERE d.mode = 'controlled_link'
				  AND sl.revoked_at IS NULL
				  AND sl.failed_pin_attempts < sl.max_pin_attempts
				  AND sl.expires_at > NOW()
				  AND sl.views_used < sl.max_views
			),
			COUNT(*) FILTER (
				WHERE d.mode = 'controlled_link'
				  AND sl.revoked_at IS NULL
				  AND sl.failed_pin_attempts >= sl.max_pin_attempts
			),
			COUNT(*) FILTER (
				WHERE d.mode = 'controlled_link'
				  AND sl.revoked_at IS NOT NULL
			)
		FROM distributions d
		LEFT JOIN share_links sl ON sl.distribution_id = d.id
	`).Scan(
		&summary.TotalDistributions,
		&summary.ZeroRetentionCount,
		&summary.VaultCount,
		&summary.ActiveLinks,
		&summary.LockedLinks,
		&summary.RevokedLinks,
	); err != nil {
		return AdminStatsResponse{}, fmt.Errorf("query distribution stats: %w", err)
	}

	if err := r.pool.QueryRow(ctx, `
		SELECT COUNT(*) FROM access_logs WHERE event_type IN ('pin_failed', 'auto_locked')
	`).Scan(&summary.FailedPinEvents); err != nil {
		return AdminStatsResponse{}, fmt.Errorf("query failed pin events: %w", err)
	}

	if err := r.pool.QueryRow(ctx, `
		SELECT COUNT(*) FROM security_audit_logs WHERE action = 'admin_doc_access_blocked'
	`).Scan(&summary.BlockedAdminAttempts); err != nil {
		return AdminStatsResponse{}, fmt.Errorf("query blocked admin attempts: %w", err)
	}

	// 3. 14-day daily trend via PostgreSQL CTE
	rows, err := r.pool.Query(ctx, `
		WITH days AS (
			SELECT generate_series(
				((NOW() AT TIME ZONE 'Asia/Jakarta')::date - INTERVAL '13 days')::date,
				(NOW() AT TIME ZONE 'Asia/Jakarta')::date,
				INTERVAL '1 day'
			)::date AS day
		),
		daily_dist AS (
			SELECT
				(created_at AT TIME ZONE 'Asia/Jakarta')::date AS day,
				COUNT(*) FILTER (WHERE mode = 'controlled_link') AS controlled_links,
				COUNT(*) FILTER (WHERE mode = 'protected_export') AS protected_exports
			FROM distributions
			WHERE created_at >= NOW() - INTERVAL '15 days'
			GROUP BY 1
		),
		daily_alerts AS (
			SELECT
				(created_at AT TIME ZONE 'Asia/Jakarta')::date AS day,
				COUNT(*) AS security_alerts
			FROM security_audit_logs
			WHERE severity IN ('warning', 'critical', 'blocked')
			  AND created_at >= NOW() - INTERVAL '15 days'
			GROUP BY 1
		)
		SELECT
			to_char(d.day, 'YYYY-MM-DD'),
			COALESCE(dd.controlled_links, 0),
			COALESCE(dd.protected_exports, 0),
			COALESCE(da.security_alerts, 0)
		FROM days d
		LEFT JOIN daily_dist dd ON dd.day = d.day
		LEFT JOIN daily_alerts da ON da.day = d.day
		ORDER BY d.day ASC
	`)
	if err != nil {
		return AdminStatsResponse{}, fmt.Errorf("query 14-day CTE stats: %w", err)
	}
	defer rows.Close()

	series := make([]DailyStatPoint, 0, 14)
	for rows.Next() {
		var pt DailyStatPoint
		if err := rows.Scan(&pt.Date, &pt.ControlledLinks, &pt.ProtectedExports, &pt.SecurityAlerts); err != nil {
			return AdminStatsResponse{}, fmt.Errorf("scan daily stat: %w", err)
		}
		pt.Total = pt.ControlledLinks + pt.ProtectedExports
		series = append(series, pt)
	}
	if err := rows.Err(); err != nil {
		return AdminStatsResponse{}, fmt.Errorf("iterate daily stats: %w", err)
	}

	var ratio ModeRatio
	if summary.TotalDistributions > 0 {
		zr := (float64(summary.ZeroRetentionCount) / float64(summary.TotalDistributions)) * 100
		ratio.ZeroRetentionPct = math.Round(zr*10) / 10
		ratio.VaultPct = math.Round((100-ratio.ZeroRetentionPct)*10) / 10
	}

	return AdminStatsResponse{
		Summary:     summary,
		ModeRatio:   ratio,
		DailySeries: series,
	}, nil
}

func (r *Repository) ListUsers(ctx context.Context, search, statusFilter string, page, limit int) (AdminUsersResponse, error) {
	where := make([]string, 0, 2)
	args := make([]any, 0, 4)

	cleanSearch := strings.TrimSpace(search)
	if cleanSearch != "" {
		args = append(args, "%"+cleanSearch+"%")
		where = append(where, fmt.Sprintf("(u.email ILIKE $%d OR u.full_name ILIKE $%d)", len(args), len(args)))
	}

	switch strings.ToLower(strings.TrimSpace(statusFilter)) {
	case "active":
		where = append(where, "u.is_suspended = FALSE")
	case "suspended":
		where = append(where, "u.is_suspended = TRUE")
	}

	whereSQL := ""
	if len(where) > 0 {
		whereSQL = "WHERE " + strings.Join(where, " AND ")
	}

	var total int
	countQuery := fmt.Sprintf("SELECT COUNT(*) FROM users u %s", whereSQL)
	if err := r.pool.QueryRow(ctx, countQuery, args...).Scan(&total); err != nil {
		return AdminUsersResponse{}, fmt.Errorf("count users: %w", err)
	}

	offset := (page - 1) * limit
	args = append(args, limit, offset)
	listQuery := fmt.Sprintf(`
		SELECT
			u.id,
			u.email,
			u.full_name,
			u.role,
			u.is_suspended,
			COUNT(d.id) AS distribution_count,
			u.created_at
		FROM users u
		LEFT JOIN distributions d ON d.owner_id = u.id
		%s
		GROUP BY u.id
		ORDER BY u.created_at DESC, u.email ASC
		LIMIT $%d OFFSET $%d
	`, whereSQL, len(args)-1, len(args))

	rows, err := r.pool.Query(ctx, listQuery, args...)
	if err != nil {
		return AdminUsersResponse{}, fmt.Errorf("list admin users: %w", err)
	}
	defer rows.Close()

	items := make([]AdminUserItem, 0)
	for rows.Next() {
		var (
			id          uuid.UUID
			email       string
			fullName    string
			role        string
			isSuspended bool
			distCount   int
			createdAt   time.Time
		)
		if err := rows.Scan(&id, &email, &fullName, &role, &isSuspended, &distCount, &createdAt); err != nil {
			return AdminUsersResponse{}, fmt.Errorf("scan admin user: %w", err)
		}
		st := "active"
		if isSuspended {
			st = "suspended"
		}
		items = append(items, AdminUserItem{
			ID:                id.String(),
			Email:             email,
			FullName:          fullName,
			Role:              role,
			IsSuspended:       isSuspended,
			Status:            st,
			DistributionCount: distCount,
			CreatedAt:         createdAt,
		})
	}
	if err := rows.Err(); err != nil {
		return AdminUsersResponse{}, fmt.Errorf("iterate admin users: %w", err)
	}

	totalPages := 1
	if total > 0 {
		totalPages = (total + limit - 1) / limit
	}

	return AdminUsersResponse{
		Items: items,
		Pagination: PaginationMeta{
			Page:       page,
			Limit:      limit,
			Total:      total,
			TotalPages: totalPages,
		},
	}, nil
}

func (r *Repository) UpdateUserStatus(
	ctx context.Context,
	actorAdminID uuid.UUID,
	targetUserID uuid.UUID,
	isSuspended bool,
	ipMasked string,
) (UpdateUserStatusResponse, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return UpdateUserStatusResponse{}, fmt.Errorf("begin update user status tx: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var (
		email     string
		fullName  string
		role      string
		createdAt time.Time
	)
	err = tx.QueryRow(ctx, `
		SELECT email, full_name, role, created_at
		FROM users
		WHERE id = $1
		FOR UPDATE
	`, targetUserID).Scan(&email, &fullName, &role, &createdAt)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return UpdateUserStatusResponse{}, ErrNotFound
		}
		return UpdateUserStatusResponse{}, fmt.Errorf("lock target user: %w", err)
	}

	if _, err := tx.Exec(ctx, `
		UPDATE users SET is_suspended = $1 WHERE id = $2
	`, isSuspended, targetUserID); err != nil {
		return UpdateUserStatusResponse{}, fmt.Errorf("update is_suspended: %w", err)
	}

	var sessionsRevoked int64
	if isSuspended {
		tag, err := tx.Exec(ctx, `
			UPDATE sessions SET revoked_at = NOW()
			WHERE user_id = $1 AND revoked_at IS NULL
		`, targetUserID)
		if err != nil {
			return UpdateUserStatusResponse{}, fmt.Errorf("revoke user sessions: %w", err)
		}
		sessionsRevoked = tag.RowsAffected()
	}

	var distCount int
	if err := tx.QueryRow(ctx, `SELECT COUNT(*) FROM distributions WHERE owner_id = $1`, targetUserID).Scan(&distCount); err != nil {
		return UpdateUserStatusResponse{}, fmt.Errorf("count target distributions: %w", err)
	}

	action := "user_reactivated"
	summary := fmt.Sprintf("Akun %s diaktifkan kembali", email)
	if isSuspended {
		action = "user_suspended"
		summary = fmt.Sprintf("Akun %s ditangguhkan", email)
	}
	if _, err := tx.Exec(ctx, `
		INSERT INTO security_audit_logs (id, actor_user_id, actor_role, action, target_type, target_id, severity, summary_text, ip_masked, created_at)
		VALUES ($1, $2, 'security_admin', $3, 'user', $4, 'info', $5, $6, NOW())
	`, uuid.New(), actorAdminID, action, email, summary, ipMasked); err != nil {
		return UpdateUserStatusResponse{}, fmt.Errorf("insert user status audit: %w", err)
	}

	if err := tx.Commit(ctx); err != nil {
		return UpdateUserStatusResponse{}, fmt.Errorf("commit update user status tx: %w", err)
	}

	st := "active"
	if isSuspended {
		st = "suspended"
	}

	return UpdateUserStatusResponse{
		User: AdminUserItem{
			ID:                targetUserID.String(),
			Email:             email,
			FullName:          fullName,
			Role:              role,
			IsSuspended:       isSuspended,
			Status:            st,
			DistributionCount: distCount,
			CreatedAt:         createdAt,
		},
		SessionsRevoked: sessionsRevoked,
	}, nil
}

func (r *Repository) ListAuditLogs(ctx context.Context, severityFilter, search string, page, limit int) (AdminAuditLogsResponse, error) {
	var counts SeverityCounts
	if err := r.pool.QueryRow(ctx, `
		SELECT
			COUNT(*),
			COUNT(*) FILTER (WHERE severity = 'blocked'),
			COUNT(*) FILTER (WHERE severity = 'critical'),
			COUNT(*) FILTER (WHERE severity = 'warning'),
			COUNT(*) FILTER (WHERE severity = 'info')
		FROM security_audit_logs
	`).Scan(&counts.All, &counts.Blocked, &counts.Critical, &counts.Warning, &counts.Info); err != nil {
		return AdminAuditLogsResponse{}, fmt.Errorf("count audit severities: %w", err)
	}

	where := make([]string, 0, 2)
	args := make([]any, 0, 4)

	cleanSev := strings.ToLower(strings.TrimSpace(severityFilter))
	if cleanSev != "" && cleanSev != "all" {
		args = append(args, cleanSev)
		where = append(where, fmt.Sprintf("severity = $%d", len(args)))
	}

	cleanSearch := strings.TrimSpace(search)
	if cleanSearch != "" {
		args = append(args, "%"+cleanSearch+"%")
		where = append(where, fmt.Sprintf(
			"(summary_text ILIKE $%d OR action ILIKE $%d OR target_id ILIKE $%d OR ip_masked ILIKE $%d)",
			len(args), len(args), len(args), len(args),
		))
	}

	whereSQL := ""
	if len(where) > 0 {
		whereSQL = "WHERE " + strings.Join(where, " AND ")
	}

	var total int
	if err := r.pool.QueryRow(ctx, fmt.Sprintf("SELECT COUNT(*) FROM security_audit_logs %s", whereSQL), args...).Scan(&total); err != nil {
		return AdminAuditLogsResponse{}, fmt.Errorf("count filtered audit logs: %w", err)
	}

	offset := (page - 1) * limit
	args = append(args, limit, offset)
	query := fmt.Sprintf(`
		SELECT id, actor_role, action, target_type, target_id, severity, summary_text, ip_masked, created_at
		FROM security_audit_logs
		%s
		ORDER BY created_at DESC
		LIMIT $%d OFFSET $%d
	`, whereSQL, len(args)-1, len(args))

	rows, err := r.pool.Query(ctx, query, args...)
	if err != nil {
		return AdminAuditLogsResponse{}, fmt.Errorf("query audit logs: %w", err)
	}
	defer rows.Close()

	items := make([]AuditLogItem, 0)
	for rows.Next() {
		var (
			id   uuid.UUID
			item AuditLogItem
		)
		if err := rows.Scan(
			&id,
			&item.ActorRole,
			&item.Action,
			&item.TargetType,
			&item.TargetID,
			&item.Severity,
			&item.SummaryText,
			&item.IPMasked,
			&item.CreatedAt,
		); err != nil {
			return AdminAuditLogsResponse{}, fmt.Errorf("scan audit log: %w", err)
		}
		item.ID = id.String()
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		return AdminAuditLogsResponse{}, fmt.Errorf("iterate audit logs: %w", err)
	}

	totalPages := 1
	if total > 0 {
		totalPages = (total + limit - 1) / limit
	}

	return AdminAuditLogsResponse{
		Items: items,
		Pagination: PaginationMeta{
			Page:       page,
			Limit:      limit,
			Total:      total,
			TotalPages: totalPages,
		},
		SeverityCounts: counts,
	}, nil
}

