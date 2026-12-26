# Chadwick Core in a container: a small web server (nginx) serving the dashboard's files.
# Start it with:  docker compose up -d --build   then open http://localhost:8080
# Keep it patched: run  docker compose build --pull --no-cache  then  docker compose up -d  about once a month.

# alpine-slim: the same web server without extra tools the dashboard doesn't need (less to patch)
FROM nginx:alpine-slim
# Apply the latest Alpine security fixes at build time, even if the base image is a few days behind
RUN apk upgrade --no-cache
COPY . /usr/share/nginx/html
EXPOSE 80
