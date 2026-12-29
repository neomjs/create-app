# Build the production bundle, then serve it from nginx.
FROM node:24-alpine AS build
WORKDIR /app

COPY . .
RUN npm ci && npm run build-all

FROM nginx:alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist/production /usr/share/nginx/html
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
