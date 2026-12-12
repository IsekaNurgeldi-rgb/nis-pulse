-- One-time setup, run as a superuser (or the managed database's admin role).
-- Replace the passwords. In production use generated secrets.
CREATE ROLE nis_owner LOGIN PASSWORD 'nis_owner';
CREATE ROLE nis_app LOGIN PASSWORD 'nis_app' NOSUPERUSER NOINHERIT NOCREATEDB NOCREATEROLE NOBYPASSRLS;
CREATE DATABASE nis_pulse OWNER nis_owner;
