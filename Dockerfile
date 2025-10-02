# Usar a imagem oficial do Node.js 20
FROM node:20

# Criar e definir o diretório de trabalho
WORKDIR /usr/src/app

# Copiar os arquivos de dependências
COPY package*.json ./

# Instalar TODAS as dependências (incluindo dev dependencies para build)
RUN npm ci

# Copiar o restante dos arquivos da aplicação
COPY . .

# Build da aplicação
RUN npm run build

# Remover dependências de desenvolvimento após o build
RUN npm prune --production

# Expor a porta que a aplicação usa
EXPOSE 5000

# Comando para iniciar a aplicação
CMD [ "npm", "start" ]
