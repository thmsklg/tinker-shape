# TinkerShape on a server

Run it once, and use it from every device in your network. You need [Docker](https://docs.docker.com/get-started/get-docker/).

```sh
git clone https://github.com/thmsklg/tinker-shape.git
cd tinker-shape
docker compose -f docker/compose.yaml up -d --build
```

Then open http://localhost:8080. Until you set a password, only the computer it runs on can open it.

## Use it from other devices

Create a file `docker/.env`, then run the last command again:

```sh
PASSWORD='a long one that you use nowhere else'
ADDRESS=0.0.0.0
```

`PASSWORD` turns the login on, and `ADDRESS` lets other devices in. Never set the address alone, or everyone in your network can read
and delete your designs.

Everyone who has the password sees the same designs. A login lasts 30 days, and a new password ends all of them. To go back, delete the
file and run the command again.

### From the internet

Over plain HTTP the password travels unencrypted. That may do at home. For the internet, put a reverse proxy with HTTPS in front, such as
Caddy, Traefik or nginx. It has to pass on `X-Forwarded-Proto`. If it runs on the same computer, leave `ADDRESS` out.

## Look after it

| To | Run |
| --- | --- |
| Update | `git pull`, then `docker compose -f docker/compose.yaml up -d --build` |
| See the logs | `docker compose -f docker/compose.yaml logs` |
| Stop it, keeping your designs | `docker compose -f docker/compose.yaml down` |

Designs and settings are files in the volume `tinker-shape-data`, and survive updates. Adding `-v` to `down` deletes them.

To keep them in a folder instead, replace `data:/data` in `docker/compose.yaml`, for example with `./data:/data`. Create the folder first;
user id 1000 must be able to write to it.

## Without Docker

`TinkerShape.zip` from [Releases](https://github.com/thmsklg/tinker-shape/releases) is the same server and only needs
[Node.js](https://nodejs.org) 22.12 or newer. Set `PASSWORD` as an environment variable, and `HOST` to `0.0.0.0` to let other devices in,
then start `start.sh`, or `start.cmd` on Windows.
