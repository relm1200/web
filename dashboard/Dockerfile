# Chadwick Core in a container: a small web server (nginx) serving the dashboard's files.
# Start it with:  docker compose up -d --build   then open http://localhost:8080
FROM nginx:alpine
COPY . /usr/share/nginx/html
EXPOSE 80
