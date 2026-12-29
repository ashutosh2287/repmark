"""Run migrations, owner checks and a backup/restore on a disposable local PostgreSQL cluster."""
import argparse
import hashlib
import os
from pathlib import Path
import shutil
import socket
import subprocess
import tempfile
import time


ROOT = Path(__file__).resolve().parents[1]
FIXTURES = ROOT / "tests" / "database"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--pg-bin", type=Path, help="Directory containing PostgreSQL tools")
    args = parser.parse_args()
    pg_bin = args.pg_bin or Path(shutil.which("psql") or "").parent
    if not (pg_bin / ("initdb.exe" if os.name == "nt" else "initdb")).exists():
        parser.error("Provide --pg-bin with the local PostgreSQL binaries.")
    env = {k: v for k, v in os.environ.items() if not k.upper().startswith("PG")}
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    with tempfile.TemporaryDirectory(prefix="repmark-db-test-") as tmp:
        directory = Path(tmp)
        data = directory / "cluster"

        def run(tool, *arguments, capture=False):
            binary = pg_bin / (tool + (".exe" if os.name == "nt" else ""))
            result = subprocess.run([str(binary), *map(str, arguments)], env=env,
                                    text=True, capture_output=capture)
            if result.returncode:
                if capture:
                    print(result.stderr)
                result.check_returncode()
            return result.stdout.strip() if capture else ""

        conn = ("-h", "127.0.0.1", "-p", str(port), "-U", "repmark_test")
        def sql(db, *options, capture=False):
            return run("psql", "-X", "-w", *conn, "-d", db, "-v", "ON_ERROR_STOP=1", *options, capture=capture)

        def manifest(db):
            digest = hashlib.sha256()
            for table in ("auth.users", "public.profiles", "public.workout_log", "public.gym_attendance",
                          "public.exercise_progress", "public.meal_plans", "storage.buckets", "storage.objects"):
                rows = sql(db, "-At", "-c", f"select to_jsonb(t)::text from {table} t order by to_jsonb(t)::text", capture=True)
                digest.update((table + "\n" + rows + "\n").encode())
            return digest.hexdigest()

        run("initdb", "-D", data, "-U", "repmark_test", "-A", "trust", "--no-locale", "-E", "UTF8", capture=True)
        # Keep the test server on loopback and avoid the host PostgreSQL
        # service's Unix socket directory on distribution-packaged builds.
        with (data / "postgresql.conf").open("a", encoding="utf-8") as config:
            config.write(f"\nlisten_addresses = '127.0.0.1'\nport = {port}\nunix_socket_directories = ''\n")
        log = directory / "postgres.log"
        try:
            run("pg_ctl", "-D", data, "-l", log, "-w", "start")
        except subprocess.CalledProcessError:
            if log.exists():
                print(log.read_text(encoding="utf-8", errors="replace"))
            raise
        try:
            run("createdb", *conn, "source_fixture")
            run("createdb", *conn, "restore_fixture")
            sql("source_fixture", "-f", FIXTURES / "platform-fixture.sql")
            for migration in sorted((ROOT / "supabase/migrations").glob("*.sql")):
                sql("source_fixture", "-f", migration)
            sql("source_fixture", "-f", FIXTURES / "seed.sql")
            original = manifest("source_fixture")
            sql("source_fixture", "-f", FIXTURES / "controls.sql")
            start = time.monotonic()
            backup = directory / "fixture.dump"
            run("pg_dump", *conn, "-Fc", "-f", backup, "source_fixture")
            run("pg_restore", *conn, "-d", "restore_fixture", "--exit-on-error", backup)
            elapsed = time.monotonic() - start
            assert manifest("restore_fixture") == original == manifest("source_fixture"), "Restore values differ"
            sql("restore_fixture", "-f", FIXTURES / "controls.sql")
            print(f"PASS identical synthetic manifest across eight tables; dump and restore {elapsed:.2f} seconds")
            print("Scope: PostgreSQL RLS and metadata only. Supabase Auth, actual Storage bytes and hosted recovery remain unverified.")
        finally:
            run("pg_ctl", "-D", data, "-m", "fast", "-w", "stop")


if __name__ == "__main__":
    main()
