// Script para gerar hash da senha
import bcrypt from 'bcrypt';

const password = 'D@nkelS2';
const saltRounds = 10;

try {
  const hash = await bcrypt.hash(password, saltRounds);
  console.log('Senha:', password);
  console.log('Hash:', hash);
  
  // Verificar se o hash está correto
  const isValid = await bcrypt.compare(password, hash);
  console.log('Hash válido:', isValid);
} catch (error) {
  console.error('Erro:', error);
}

