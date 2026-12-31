#!/bin/sh
PATH=/usr/bin:/bin
LC_ALL=C
export PATH LC_ALL
CHROME=${CHROME_BIN:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}
if [ ! -f "$CHROME" ] || [ ! -x "$CHROME" ]; then
	echo "shots: Chrome not found at $CHROME (set CHROME_BIN)" >&2
	exit 1
fi

# TMPDIR is ignored on purpose: inside a sandboxed session it names a folder the sandbox can write, and whoever can write the base folder can swap these folders for links.
base=${SHOTS_TMP:-}
if [ -z "$base" ]; then
	base=$(getconf DARWIN_USER_TEMP_DIR 2>/dev/null)
	base=${base%/}
	[ -n "$base" ] || base=/tmp
fi
profile=$(mktemp -d "$base/shots-profile.XXXXXX" 2>/dev/null)
out=$(mktemp -d "$base/shots-out.XXXXXX" 2>/dev/null)
if [ -z "$profile" ] || [ -z "$out" ]; then
	[ -z "$profile" ] || rmdir "$profile"
	[ -z "$out" ] || rmdir "$out"
	echo "shots: cannot make a folder under $base" >&2
	exit 1
fi
trap 'rm -rf "$profile"; rmdir "$out" 2>/dev/null' EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
trap 'exit 129' HUP
echo "shots: folder $out"

tab=$(printf '\t')
newline='
'
total=0
overflowing=0
seen=$newline

refuse() {
	printf 'shots: refused: %s\n' "$(printf '%s' "$1" | LC_ALL=C tr -c ' -~' '?')" >&2
	exit 1
}

valid() {
	case "$line" in
	*"$tab"*"$tab"*"$tab"*"$tab"*"$tab"*) return 1 ;;
	*"$tab"*"$tab"*"$tab"*"$tab"*) ;;
	*) return 1 ;;
	esac
	width=${line%%"$tab"*}
	rest=${line#*"$tab"}
	height=${rest%%"$tab"*}
	rest=${rest#*"$tab"}
	dpr=${rest%%"$tab"*}
	rest=${rest#*"$tab"}
	url=${rest%%"$tab"*}
	name=${rest#*"$tab"}

	case "$width" in '' | *[!0-9]*) return 1 ;; esac
	case "$height" in '' | *[!0-9]*) return 1 ;; esac
	case "$dpr" in '' | *[!0-9.]* | .* | *. | *.*.*) return 1 ;; esac

	case "$url" in http://127.0.0.1:*) ;; *) return 1 ;; esac
	after=${url#http://127.0.0.1:}
	case "$after" in */*) ;; *) return 1 ;; esac
	port=${after%%/*}
	case "$port" in '' | *[!0-9]*) return 1 ;; esac

	case "$name" in [a-z0-9]*) ;; *) return 1 ;; esac
	case "$name" in *[!a-z0-9._-]*) return 1 ;; esac
	case "$name" in *.png) ;; *) return 1 ;; esac
	case "$seen" in *"$newline$name$newline"*) return 1 ;; esac
}

while IFS= read -r line || [ -n "$line" ]; do
	valid || refuse "$line"
	seen=$seen$name$newline
	total=$((total + 1))

	dom=$("$CHROME" --headless=new --disable-gpu --enable-unsafe-swiftshader --no-first-run --no-default-browser-check \
		--disable-extensions --disable-background-networking --disable-component-update \
		--disable-sync --disable-default-apps --no-pings --hide-scrollbars \
		--proxy-server=127.0.0.1:9 --proxy-bypass-list='<-loopback>;127.0.0.1' \
		--host-resolver-rules='MAP * ~NOTFOUND , EXCLUDE 127.0.0.1' \
		--force-webrtc-ip-handling-policy=disable_non_proxied_udp \
		--user-data-dir="$profile" --window-size="$width,$height" \
		--force-device-scale-factor="$dpr" --virtual-time-budget=5000 \
		--screenshot="$out/$name" --dump-dom "$url" </dev/null 2>/dev/null)

	if [ ! -f "$out/$name" ] || [ ! -s "$out/$name" ]; then
		echo "shots: $name was not written" >&2
		exit 1
	fi
	case "$dom" in
	*'data-ready="1"'*) ;;
	*)
		echo "shots: $name did not report ready" >&2
		exit 1
		;;
	esac

	overflow=
	case "$dom" in
	*'data-overflow="'*)
		overflow=${dom#*data-overflow=\"}
		overflow=${overflow%%\"*}
		;;
	esac
	case "$overflow" in
	'' | *[!0-9]*)
		echo "shots: $name reported a bad overflow value" >&2
		exit 1
		;;
	esac
	if [ -n "${overflow#"${overflow%%[!0]*}"}" ]; then
		echo "shots: $name overflows sideways by $overflow px" >&2
		overflowing=$((overflowing + 1))
	fi
done

if [ "$total" -eq 0 ]; then
	echo "shots: no lines to read" >&2
	exit 1
fi
if [ "$overflowing" -gt 0 ]; then
	echo "shots: $overflowing of $total images overflow sideways" >&2
	exit 1
fi
echo "shots ok: $total images"
