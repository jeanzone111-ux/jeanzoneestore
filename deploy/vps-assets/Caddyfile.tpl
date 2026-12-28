# Caddy for __STORE__ — generated from env-backups/__STORE__.env.local
# Do not edit on the server: regenerate with `npm run vps:provision -- --store=__STORE__`
# Media is served from this store's OWN disk (RULE VPS-STORAGE1) — no R2, no Supabase.

{
	email __ADMIN_EMAIL__
	acme_ca https://acme.zerossl.com/v2/DV90
	key_type rsa2048
	servers {
		protocols h1 h2
		timeouts {
			read_header 10s
			read_body 30s
			write 30s
			idle 2m
		}
	}
}

# Apex → www
__APEX__ {
	redir https://__DOMAIN__{uri} permanent
}

(__STORE___app) {
	encode zstd gzip

	log {
		output file /var/log/caddy/__STORE__-access.log {
			roll_size 50mb
			roll_keep 10
			roll_keep_for 168h
		}
		format console
	}

	header {
		Strict-Transport-Security "max-age=31536000; includeSubDomains; preload"
		X-Content-Type-Options "nosniff"
		Referrer-Policy "strict-origin-when-cross-origin"
		X-Frame-Options "SAMEORIGIN"
		Permissions-Policy "camera=(), microphone=(), geolocation=(), payment=(), usb=(), magnetometer=(), gyroscope=(), accelerometer=(), interest-cohort=()"
		Content-Security-Policy-Report-Only "default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'self'; form-action 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval' https:; style-src 'self' 'unsafe-inline' https:; img-src 'self' data: blob: https:; media-src 'self' blob: https:; font-src 'self' data: https:; connect-src 'self' https: wss:; frame-src 'self' https:; worker-src 'self' blob:; manifest-src 'self'"
		-Server
	}

	@admin_paths path /admin /admin/* /api/admin/*
	header @admin_paths {
		X-Robots-Tag "noindex, nofollow, noarchive, nosnippet"
		Cache-Control "no-store, no-cache, must-revalidate"
	}

	@api_paths path /api/*
	header @api_paths {
		Cache-Control "no-store, no-cache, must-revalidate"
	}

	# Static chunks: active container first, archived copy as fallback so open
	# browser tabs never 404 across a deploy.
	handle /_next/static/* {
		import /etc/caddy/__STORE__-static-proxy.caddy
	}

	handle {
		import /etc/caddy/__STORE__-app-proxy.caddy
	}
}

__DOMAIN__ {
	rate_limit {
		zone __STORE___domain_per_ip {
			key {remote_host}
			events 120
			window 10s
			ipv6_prefix 64
		}
	}
	import __STORE___app
}

# Pre-cutover staging hostname (DNS-only record, no proxy)
__STAGING_HOST__ {
	rate_limit {
		zone __STORE___staging_per_ip {
			key {remote_host}
			events 120
			window 10s
			ipv6_prefix 64
		}
	}
	import __STORE___app
}

# Media: files live on this server's disk, immutable + CORS-open for the storefront
__MEDIA_HOST__ {
	encode zstd gzip
	header {
		Cache-Control "public, max-age=31536000, immutable"
		Access-Control-Allow-Origin "*"
		X-Content-Type-Options "nosniff"
		-Server
	}
	root * __MEDIA_DIR__
	file_server {
		precompressed
	}
}

# Supabase proxy (Auth/REST/Realtime) — keeps the DB origin out of the browser
__API_HOST__ {
	encode zstd gzip
	header {
		Strict-Transport-Security "max-age=31536000; includeSubDomains" 
		X-Content-Type-Options "nosniff"
		Cache-Control "no-store, no-cache, must-revalidate"
		-Server
	}
	reverse_proxy https://__SUPABASE_REF__.supabase.co {
		header_up Host __SUPABASE_REF__.supabase.co
		header_up X-Real-IP {remote_host}
		transport http {
			tls_server_name __SUPABASE_REF__.supabase.co
		}
	}
}
