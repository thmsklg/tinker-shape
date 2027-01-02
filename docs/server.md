# Knubbel on a server

Run it once, and use it from every device in your network. You need [Docker](https://docs.docker.com/get-started/get-docker/).

In an empty folder, get the one file it needs, and start it:

```sh
curl -O https://raw.githubusercontent.com/thmsklg/knubbel/main/docker/compose.yaml
docker compose up -d
```

Then open http://localhost:8080. Until you change the settings, only the computer it runs on can open it.

## Use it from other devices

Create a file called `.env` beside `compose.yaml`, then run `docker compose up -d` again:

```sh
PASSWORD='a long one that you use nowhere else'
ADDRESS=0.0.0.0
```

Never set the address without a password, or everyone in your network can read and delete your designs.

Everyone who has the password sees the same designs. Do not change one design on two devices at the same time: the last one to save wins.
A login lasts 30 days, and a new password ends all of them.

### All settings

They all go into `.env`, and none of them has to be there.

| Setting | What it does | Without it |
| --- | --- | --- |
| `PASSWORD` | Turns the login on | Nobody is asked for a password |
| `ADDRESS` | Who can reach it: `0.0.0.0` lets other devices in | Only this computer |
| `PORT` | The number after the colon in the address | `8080` |
| `DATA` | A folder for the designs, such as `./data` | Docker keeps them in the volume `tinker-shape-data` |

Create the folder for `DATA` first; user id 1000 must be able to write to it. Designs that are already in the volume are not moved there.

### From the internet

Over plain HTTP the password travels unencrypted. That may do at home. For the internet, put a reverse proxy with HTTPS in front, such as
Caddy, Traefik or nginx. It has to pass on `X-Forwarded-Proto`. If it runs on the same computer, leave `ADDRESS` out.

## Look after it

| To | Run |
| --- | --- |
| Update | `docker compose pull`, then `docker compose up -d` |
| See the logs | `docker compose logs` |
| Stop it, keeping your designs | `docker compose down` |

Designs and settings survive updates. Adding `-v` to `down` deletes them.

To try the newest changes before they are stable, write `preview` instead of `latest` in `compose.yaml`. Designs saved there may not open
in the stable version until it has caught up.

## Without Docker

`Knubbel.zip` from [Releases](https://github.com/thmsklg/knubbel/releases) is the same server and only needs
[Node.js](https://nodejs.org) 22.12 or newer. Set `PASSWORD` as an environment variable, and `HOST` to `0.0.0.0` to let other devices in,
then start `start.sh`, or `start.cmd` on Windows.
