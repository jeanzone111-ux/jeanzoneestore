# Caddy for __STORE__ — generated from env-backups/__STORE__.env.local
# Do not edit on the server: regenerate with `npm run vps:provision -- --store=__STORE__`
# Media is served from this store's OWN disk (RULE VPS-STORAGE1) — no R2, no Supabase.

{
	email __ADMIN_EMAIL__
	acme_ca https://acme.zerossl.com/v2/DV90
	key_type rsa2048
	servers {
		protocols h1 h2
	}
}

# Apex → www
__APEX__ {
	redir https://__DOMAIN__{uri} permanent
}

(__STORE___app) {
	encode zstd gzip

	header {
		Strict-Transport-Security "max-age=31536000; includeSubDomains; preload"
		X-Content-Type-Options "nosniff"
		Referrer-Policy "strict-origin-when-cross-origin"
		X-Frame-Options "SAMEORIGIN"
		-Server
	}

	@admin_paths path /admin /admin/* /api/admin/*
	header @admin_paths {
		X-Robots-Tag "noindex, nofollow, noarchive, nosnippet"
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
	import __STORE___app
}

# Pre-cutover staging hostname (DNS-only record, no proxy)
__STAGING_HOST__ {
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
