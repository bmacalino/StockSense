"""Create accounts and, optionally, load the sample store and train a first model.

    uv run python -m scripts.seed --email owner@store.ph --name "Store owner" --sample
    uv run python -m scripts.seed --email staff@store.ph --name "Cashier" --role staff

The password is asked for unless --password is given.
"""
import argparse
import getpass
import sys

from sqlmodel import Session, select

from app.auth import hash_password
from app.db import engine
from app.main import migrate
from app.ml.pipeline import TrainError
from app.models import Role, User
from app.services import load_sample, train_and_save


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--email", help="account email")
    ap.add_argument("--name", default="Admin")
    ap.add_argument("--password", help="at least 8 characters (asked for if left out)")
    ap.add_argument("--role", choices=["admin", "staff"], default="admin")
    ap.add_argument("--sample", action="store_true", help="replace all data with the sample store and train a model")
    a = ap.parse_args()
    migrate()
    with Session(engine) as s:
        user = None
        if a.email:
            email = a.email.strip().lower()
            pw = a.password or getpass.getpass(f"Password for {email}: ")
            if len(pw) < 8:
                print("The password needs at least 8 characters.", file=sys.stderr)
                return 1
            user = s.exec(select(User).where(User.email == email)).first()
            if user:
                user.name, user.role, user.password_hash, user.active = a.name, Role(a.role), hash_password(pw), True
                print(f"Updated {email} ({a.role}).")
            else:
                user = User(name=a.name, email=email, password_hash=hash_password(pw), role=Role(a.role))
                print(f"Created {email} ({a.role}).")
            s.add(user)
            s.commit()
            s.refresh(user)
        if a.sample:
            out = load_sample(s)
            print(f"Loaded the sample store: {out['items_created']} items, {out['transactions']} transactions.")
            try:
                run = train_and_save(s, user)
                print(f"Trained model run #{run.id}: {run.metrics['acc'] * 100:.1f}% test accuracy ({run.mode} labels).")
            except TrainError as e:
                print(f"Couldn’t train: {e}", file=sys.stderr)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
