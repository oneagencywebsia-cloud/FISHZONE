FROM nginx:alpine
# Servicio de capturas de la comunidad (Node) junto a nginx. Los datos viven en /data (volumen persistente).
RUN apk add --no-cache nodejs npm su-exec \
 && addgroup -S app && adduser -S -G app -H -s /sbin/nologin app
ENV NODE_ENV=production DATA_DIR=/data CAPTURAS_PORT=3000 CAPTURAS_HOST=127.0.0.1
WORKDIR /app
COPY server/package.json server/package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY server/config.js server/security.js server/store.js server/images.js server/validate.js server/species.js server/render.js server/admin.js server/server.js server/shell-head.html server/shell-tail.html ./
COPY fz-proxy.conf /etc/nginx/fz-proxy.conf
COPY docker-entrypoint.sh /docker-entrypoint-fz.sh
RUN chmod +x /docker-entrypoint-fz.sh
COPY nginx.conf /etc/nginx/nginx.conf
COPY index.html /usr/share/nginx/html/index.html
COPY fonts/bebas-neue-latin.woff2 /usr/share/nginx/html/fonts/bebas-neue-latin.woff2
COPY fonts/dm-sans-latin.woff2 /usr/share/nginx/html/fonts/dm-sans-latin.woff2
COPY fonts/playfair-display-latin.woff2 /usr/share/nginx/html/fonts/playfair-display-latin.woff2
COPY 404.html /usr/share/nginx/html/404.html
COPY ads.txt /usr/share/nginx/html/ads.txt
COPY privacidad.html /usr/share/nginx/html/privacidad.html
COPY cookies.html /usr/share/nginx/html/cookies.html
COPY aviso-legal.html /usr/share/nginx/html/aviso-legal.html
COPY sobre-fishzone.html /usr/share/nginx/html/sobre-fishzone.html
COPY contacto.html /usr/share/nginx/html/contacto.html
COPY pesca-en-cordoba.html /usr/share/nginx/html/pesca-en-cordoba.html
COPY tiendas-de-pesca-en-cordoba.html /usr/share/nginx/html/tiendas-de-pesca-en-cordoba.html
COPY embalses-de-andalucia.html /usr/share/nginx/html/embalses-de-andalucia.html
COPY pesca-black-bass-andalucia.html /usr/share/nginx/html/pesca-black-bass-andalucia.html
COPY carpfishing-andalucia.html /usr/share/nginx/html/carpfishing-andalucia.html
COPY pesca-a-mosca-truchas-andalucia.html /usr/share/nginx/html/pesca-a-mosca-truchas-andalucia.html
COPY licencia-de-pesca-en-andalucia.html /usr/share/nginx/html/licencia-de-pesca-en-andalucia.html
COPY pesca-del-siluro-en-andalucia.html /usr/share/nginx/html/pesca-del-siluro-en-andalucia.html
COPY pesca-del-barbo-iberico.html /usr/share/nginx/html/pesca-del-barbo-iberico.html
COPY calendario-de-pesca-en-andalucia.html /usr/share/nginx/html/calendario-de-pesca-en-andalucia.html
COPY guia-principiantes-pesca.html /usr/share/nginx/html/guia-principiantes-pesca.html
COPY nudos-de-pesca.html /usr/share/nginx/html/nudos-de-pesca.html
COPY pesca-a-spinning.html /usr/share/nginx/html/pesca-a-spinning.html
COPY montajes-carpfishing.html /usr/share/nginx/html/montajes-carpfishing.html
COPY montaje-hair-rig-carpfishing.html /usr/share/nginx/html/montaje-hair-rig-carpfishing.html
COPY montaje-chod-rig-carpfishing.html /usr/share/nginx/html/montaje-chod-rig-carpfishing.html
COPY montaje-helicoptero-carpfishing.html /usr/share/nginx/html/montaje-helicoptero-carpfishing.html
COPY cebos-y-boilies-carpa.html /usr/share/nginx/html/cebos-y-boilies-carpa.html
COPY canas-y-carretes-guia.html /usr/share/nginx/html/canas-y-carretes-guia.html
COPY equipo-basico-para-empezar-a-pescar.html /usr/share/nginx/html/equipo-basico-para-empezar-a-pescar.html
COPY canas-para-carpfishing.html /usr/share/nginx/html/canas-para-carpfishing.html
COPY normativa-pesca-continental-andalucia.html /usr/share/nginx/html/normativa-pesca-continental-andalucia.html
COPY especies-invasoras-pesca-andalucia.html /usr/share/nginx/html/especies-invasoras-pesca-andalucia.html
COPY primera-salida-de-pesca-checklist.html /usr/share/nginx/html/primera-salida-de-pesca-checklist.html
COPY que-comprar-para-surfcasting.html /usr/share/nginx/html/que-comprar-para-surfcasting.html
COPY que-comprar-para-pesca-a-spinning.html /usr/share/nginx/html/que-comprar-para-pesca-a-spinning.html
COPY licencia-interautonomica-pesca.html /usr/share/nginx/html/licencia-interautonomica-pesca.html
COPY sonda-en-kayak-pesca-andalucia.html /usr/share/nginx/html/sonda-en-kayak-pesca-andalucia.html
COPY pesca-nocturna-andalucia.html /usr/share/nginx/html/pesca-nocturna-andalucia.html
COPY canas-y-cebos-permitidos-pesca-andalucia.html /usr/share/nginx/html/canas-y-cebos-permitidos-pesca-andalucia.html
COPY especies-pescables-y-tallas-minimas-andalucia.html /usr/share/nginx/html/especies-pescables-y-tallas-minimas-andalucia.html
COPY surfcasting-costa-andalucia.html /usr/share/nginx/html/surfcasting-costa-andalucia.html
COPY pesca-submarina-andalucia.html /usr/share/nginx/html/pesca-submarina-andalucia.html
COPY pesca-en-sevilla.html /usr/share/nginx/html/pesca-en-sevilla.html
COPY pesca-en-malaga.html /usr/share/nginx/html/pesca-en-malaga.html
COPY pesca-en-granada.html /usr/share/nginx/html/pesca-en-granada.html
COPY pesca-en-jaen.html /usr/share/nginx/html/pesca-en-jaen.html
COPY pesca-en-cadiz.html /usr/share/nginx/html/pesca-en-cadiz.html
COPY pesca-en-huelva.html /usr/share/nginx/html/pesca-en-huelva.html
COPY pesca-embalse-iznajar.html /usr/share/nginx/html/pesca-embalse-iznajar.html
COPY pesca-embalse-la-brena-ii.html /usr/share/nginx/html/pesca-embalse-la-brena-ii.html
COPY pesca-embalse-guadalmellato.html /usr/share/nginx/html/pesca-embalse-guadalmellato.html
COPY licencia-pesca-maritima-recreo-andalucia.html /usr/share/nginx/html/licencia-pesca-maritima-recreo-andalucia.html
COPY pesca-en-almeria.html /usr/share/nginx/html/pesca-en-almeria.html
COPY donde-pescar-en-andalucia.html /usr/share/nginx/html/donde-pescar-en-andalucia.html
COPY pesca-del-lucio-en-andalucia.html /usr/share/nginx/html/pesca-del-lucio-en-andalucia.html
COPY pesca-dorada-andalucia.html /usr/share/nginx/html/pesca-dorada-andalucia.html
COPY pesca-lubina-andalucia.html /usr/share/nginx/html/pesca-lubina-andalucia.html
COPY blog/ /usr/share/nginx/html/blog/
COPY legal.css /usr/share/nginx/html/legal.css
COPY guia.css /usr/share/nginx/html/guia.css
COPY scenes.css /usr/share/nginx/html/scenes.css
COPY ios.css /usr/share/nginx/html/ios.css
COPY ios.js /usr/share/nginx/html/ios.js
COPY perf.js /usr/share/nginx/html/perf.js
COPY consent.js /usr/share/nginx/html/consent.js
COPY capturas.css /usr/share/nginx/html/capturas.css
COPY capturas.js /usr/share/nginx/html/capturas.js
COPY engage.js /usr/share/nginx/html/engage.js
COPY robots.txt /usr/share/nginx/html/robots.txt
COPY llms.txt /usr/share/nginx/html/llms.txt
COPY llms-full.txt /usr/share/nginx/html/llms-full.txt
COPY 2b2ccecb6e9ee692d2c0ac4077d1b1f8.txt /usr/share/nginx/html/2b2ccecb6e9ee692d2c0ac4077d1b1f8.txt
COPY sitemap.xml /usr/share/nginx/html/sitemap.xml
COPY site.webmanifest /usr/share/nginx/html/site.webmanifest
COPY og-image.jpg /usr/share/nginx/html/og-image.jpg
COPY favicon.ico /usr/share/nginx/html/favicon.ico
COPY favicon-16x16.png /usr/share/nginx/html/favicon-16x16.png
COPY favicon-32x32.png /usr/share/nginx/html/favicon-32x32.png
COPY favicon-192x192.png /usr/share/nginx/html/favicon-192x192.png
COPY favicon-512x512.png /usr/share/nginx/html/favicon-512x512.png
COPY apple-touch-icon.png /usr/share/nginx/html/apple-touch-icon.png
COPY logotipo-150-v3.webp /usr/share/nginx/html/logotipo-150-v3.webp
COPY logotipo-150-v3-pc.webp /usr/share/nginx/html/logotipo-150-v3-pc.webp
COPY logotipo-512-v3.webp /usr/share/nginx/html/logotipo-512-v3.webp
COPY logotipo-512-v3-pc.webp /usr/share/nginx/html/logotipo-512-v3-pc.webp
COPY logotipo-1024-v3.webp /usr/share/nginx/html/logotipo-1024-v3.webp
COPY logotipo-1024-v3-pc.webp /usr/share/nginx/html/logotipo-1024-v3-pc.webp
COPY img/ /usr/share/nginx/html/img/
# Si la configuración de nginx no es válida, la construcción falla y sigue publicada la versión anterior.
RUN nginx -t
EXPOSE 80
CMD ["/docker-entrypoint-fz.sh"]
