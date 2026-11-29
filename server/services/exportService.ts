import * as XLSX from 'xlsx';
import { ChartJSNodeCanvas } from 'chartjs-node-canvas';
import { jsPDF } from 'jspdf';
import type { User, Bill, Income, Category, Goal, Transaction, Notification } from "@shared/schema";
import { Chart, registerables } from 'chart.js';

// Register Chart.js components
Chart.register(...registerables);

interface ExportData {
  user: Partial<User>;
  categories: Category[];
  bills: Bill[];
  incomes: Income[];
  transactions: Transaction[];
  notifications: Notification[];
  goals: Goal[];
  exportedAt: string;
}

export class ExportService {
  
  /**
   * Gera arquivo Excel com múltiplas abas contendo os dados financeiros
   */
  static generateExcel(data: ExportData): Buffer {
    const workbook = XLSX.utils.book_new();

    // Aba 1: Resumo Financeiro
    const summaryData = [
      ['FinanFamily - Relatório Financeiro'],
      ['Exportado em:', new Date(data.exportedAt).toLocaleString('pt-BR')],
      ['Usuário:', `${data.user.firstName || ''} ${data.user.lastName || ''}`.trim()],
      ['Email:', data.user.email || ''],
      [''],
      ['RESUMO GERAL'],
      ['Total de Contas:', data.bills.length],
      ['Total de Receitas:', data.incomes.length],
      ['Total de Categorias:', data.categories.length],
      ['Total de Metas:', data.goals.length],
      [''],
      ['VALORES'],
      ['Receita Mensal Total:', data.incomes
        .filter(i => i.isRecurring)
        .reduce((sum, income) => sum + parseFloat(income.amount), 0)
        .toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })],
      ['Gastos Mensais Totais:', data.bills
        .reduce((sum, bill) => sum + parseFloat(bill.amount), 0)
        .toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })],
    ];

    const summaryWs = XLSX.utils.aoa_to_sheet(summaryData);
    XLSX.utils.book_append_sheet(workbook, summaryWs, 'Resumo');

    // Aba 2: Contas a Pagar
    if (data.bills.length > 0) {
      const billsData = [
        ['Nome', 'Valor', 'Dia do Vencimento', 'Categoria', 'Descrição', 'Pago', 'Recorrente', 'Data de Pagamento', 'Método de Pagamento'],
        ...data.bills.map(bill => {
          const category = data.categories.find(c => c.id === bill.categoryId);
          return [
            bill.name,
            parseFloat(bill.amount),
            bill.dueDay,
            category?.name || 'Sem categoria',
            bill.description || '',
            bill.isPaid ? 'Sim' : 'Não',
            bill.isRecurring ? 'Sim' : 'Não',
            bill.paymentDate || '',
            bill.paymentMethod || ''
          ];
        })
      ];

      const billsWs = XLSX.utils.aoa_to_sheet(billsData);
      
      // Aplicar formatação de moeda na coluna B (Valor)
      const range = XLSX.utils.decode_range(billsWs['!ref']!);
      for (let R = 1; R <= range.e.r; ++R) {
        const cellAddress = XLSX.utils.encode_cell({c: 1, r: R});
        if (billsWs[cellAddress] && typeof billsWs[cellAddress].v === 'number') {
          billsWs[cellAddress].z = '"R$"#,##0.00';
        }
      }
      
      XLSX.utils.book_append_sheet(workbook, billsWs, 'Contas a Pagar');
    }

    // Aba 3: Receitas
    if (data.incomes.length > 0) {
      const incomesData = [
        ['Fonte', 'Descrição', 'Valor', 'Dia do Recebimento', 'Recorrente', 'Data'],
        ...data.incomes.map(income => [
          income.source,
          income.description,
          parseFloat(income.amount),
          income.receiptDay || '',
          income.isRecurring ? 'Sim' : 'Não',
          income.date || ''
        ])
      ];

      const incomesWs = XLSX.utils.aoa_to_sheet(incomesData);
      
      // Aplicar formatação de moeda na coluna C (Valor)
      const range = XLSX.utils.decode_range(incomesWs['!ref']!);
      for (let R = 1; R <= range.e.r; ++R) {
        const cellAddress = XLSX.utils.encode_cell({c: 2, r: R});
        if (incomesWs[cellAddress] && typeof incomesWs[cellAddress].v === 'number') {
          incomesWs[cellAddress].z = '"R$"#,##0.00';
        }
      }
      
      XLSX.utils.book_append_sheet(workbook, incomesWs, 'Receitas');
    }

    // Aba 4: Categorias
    if (data.categories.length > 0) {
      const categoriesData = [
        ['Nome', 'Cor', 'Ícone', 'Total Gasto'],
        ...data.categories.map(category => {
          const categoryBills = data.bills.filter(b => b.categoryId === category.id);
          const totalSpent = categoryBills.reduce((sum, bill) => sum + parseFloat(bill.amount), 0);
          return [
            category.name,
            category.color,
            category.icon,
            totalSpent
          ];
        })
      ];

      const categoriesWs = XLSX.utils.aoa_to_sheet(categoriesData);
      
      // Aplicar formatação de moeda na coluna D (Total Gasto)
      const range = XLSX.utils.decode_range(categoriesWs['!ref']!);
      for (let R = 1; R <= range.e.r; ++R) {
        const cellAddress = XLSX.utils.encode_cell({c: 3, r: R});
        if (categoriesWs[cellAddress] && typeof categoriesWs[cellAddress].v === 'number') {
          categoriesWs[cellAddress].z = '"R$"#,##0.00';
        }
      }
      
      XLSX.utils.book_append_sheet(workbook, categoriesWs, 'Categorias');
    }

    // Aba 5: Metas Financeiras
    if (data.goals.length > 0) {
      const goalsData = [
        ['Nome', 'Tipo', 'Valor Meta', 'Valor Atual', 'Progresso %', 'Período', 'Data Meta', 'Ativo'],
        ...data.goals.map(goal => {
          const progress = parseFloat(goal.targetAmount) > 0 
            ? (parseFloat(goal.currentAmount || '0') / parseFloat(goal.targetAmount)) * 100 
            : 0;
          
          return [
            goal.name,
            goal.type,
            parseFloat(goal.targetAmount),
            parseFloat(goal.currentAmount || '0'),
            `${progress.toFixed(1)}%`,
            goal.period,
            goal.targetDate || '',
            goal.isActive ? 'Sim' : 'Não'
          ];
        })
      ];

      const goalsWs = XLSX.utils.aoa_to_sheet(goalsData);
      
      // Aplicar formatação de moeda nas colunas C e D
      const range = XLSX.utils.decode_range(goalsWs['!ref']!);
      for (let R = 1; R <= range.e.r; ++R) {
        for (let C = 2; C <= 3; ++C) {
          const cellAddress = XLSX.utils.encode_cell({c: C, r: R});
          if (goalsWs[cellAddress] && typeof goalsWs[cellAddress].v === 'number') {
            goalsWs[cellAddress].z = '"R$"#,##0.00';
          }
        }
      }
      
      XLSX.utils.book_append_sheet(workbook, goalsWs, 'Metas Financeiras');
    }

    return XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });
  }

  /**
   * Gera arquivo PDF com gráficos e resumo financeiro
   */
  static async generatePDF(data: ExportData): Promise<Buffer> {
    const pdf = new jsPDF();
    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();
    
    let yPosition = 20;

    // Cabeçalho
    pdf.setFontSize(20);
    pdf.setTextColor(40, 130, 240);
    pdf.text('FinanFamily - Relatório Financeiro', 20, yPosition);
    
    yPosition += 15;
    pdf.setFontSize(10);
    pdf.setTextColor(100, 100, 100);
    pdf.text(`Exportado em: ${new Date(data.exportedAt).toLocaleString('pt-BR')}`, 20, yPosition);
    pdf.text(`Usuário: ${data.user.firstName || ''} ${data.user.lastName || ''}`.trim(), 20, yPosition + 10);

    yPosition += 30;

    // Resumo Financeiro
    pdf.setFontSize(16);
    pdf.setTextColor(0, 0, 0);
    pdf.text('Resumo Financeiro', 20, yPosition);
    
    yPosition += 15;
    pdf.setFontSize(12);
    
    const monthlyIncome = data.incomes
      .filter(i => i.isRecurring)
      .reduce((sum, income) => sum + parseFloat(income.amount), 0);
      
    const monthlyExpenses = data.bills
      .reduce((sum, bill) => sum + parseFloat(bill.amount), 0);
      
    const balance = monthlyIncome - monthlyExpenses;

    pdf.text(`Receita Mensal: ${monthlyIncome.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}`, 20, yPosition);
    pdf.text(`Gastos Mensais: ${monthlyExpenses.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}`, 20, yPosition + 10);
    
    pdf.setTextColor(balance >= 0 ? 0 : 255, balance >= 0 ? 128 : 0, 0);
    pdf.text(`Saldo: ${balance.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}`, 20, yPosition + 20);
    pdf.setTextColor(0, 0, 0);

    yPosition += 40;

    // Gráfico de Categorias (se houver dados)
    if (data.categories.length > 0 && data.bills.length > 0) {
      const categoryData = data.categories.map(category => {
        const categoryBills = data.bills.filter(b => b.categoryId === category.id);
        const total = categoryBills.reduce((sum, bill) => sum + parseFloat(bill.amount), 0);
        return {
          label: category.name,
          value: total,
          color: category.color
        };
      }).filter(c => c.value > 0);

      if (categoryData.length > 0) {
        try {
          // Configuração do canvas para gráficos
          const chartCanvas = new ChartJSNodeCanvas({
            width: 400,
            height: 300,
            backgroundColour: 'white'
          });

          const chartConfig = {
            type: 'pie' as const,
            data: {
              labels: categoryData.map(c => c.label),
              datasets: [{
                data: categoryData.map(c => c.value),
                backgroundColor: categoryData.map(c => c.color),
                borderWidth: 2,
                borderColor: '#ffffff'
              }]
            },
            options: {
              responsive: false,
              plugins: {
                title: {
                  display: true,
                  text: 'Gastos por Categoria',
                  font: { size: 16 }
                },
                legend: {
                  position: 'bottom' as const,
                  labels: {
                    font: { size: 10 }
                  }
                }
              }
            }
          };

          const chartBuffer = await chartCanvas.renderToBuffer(chartConfig);
          
          // Verificar se há espaço na página
          if (yPosition + 120 > pageHeight - 20) {
            pdf.addPage();
            yPosition = 20;
          }
          
          pdf.text('Distribuição de Gastos por Categoria', 20, yPosition);
          yPosition += 10;
          
          // Adicionar gráfico ao PDF
          pdf.addImage(chartBuffer, 'PNG', 20, yPosition, 100, 75);
          yPosition += 85;
        } catch (error) {
          console.error('Erro ao gerar gráfico:', error);
          // Continue sem gráfico se der erro
          pdf.text('Erro ao gerar gráfico de categorias', 20, yPosition);
          yPosition += 20;
        }
      }
    }

    // Nova página para tabelas
    pdf.addPage();
    yPosition = 20;

    // Tabela de Contas
    if (data.bills.length > 0) {
      pdf.setFontSize(14);
      pdf.text('Contas a Pagar', 20, yPosition);
      yPosition += 15;

      pdf.setFontSize(10);
      const billsTable = data.bills.slice(0, 15).map(bill => {
        const category = data.categories.find(c => c.id === bill.categoryId);
        return [
          bill.name.substring(0, 20),
          `R$ ${parseFloat(bill.amount).toFixed(2)}`,
          bill.dueDay != null ? bill.dueDay.toString() : (bill.dueDate ? String(bill.dueDate) : '-'),
          (category?.name || 'Sem categoria').substring(0, 15),
          bill.isPaid ? 'Pago' : 'Pendente'
        ];
      });

      // Cabeçalho da tabela
      const headers = ['Nome', 'Valor', 'Dia', 'Categoria', 'Status'];
      let xPosition = 20;
      const colWidths = [40, 25, 15, 35, 25];
      
      pdf.setFillColor(240, 240, 240);
      pdf.rect(xPosition, yPosition - 5, colWidths.reduce((a, b) => a + b, 0), 10, 'F');
      
      headers.forEach((header, i) => {
        pdf.text(header, xPosition, yPosition);
        xPosition += colWidths[i];
      });
      
      yPosition += 10;

      // Dados da tabela
      billsTable.forEach(row => {
        xPosition = 20;
        row.forEach((cell, i) => {
          pdf.text(cell, xPosition, yPosition);
          xPosition += colWidths[i];
        });
        yPosition += 8;
        
        if (yPosition > pageHeight - 20) {
          pdf.addPage();
          yPosition = 20;
        }
      });
    }

    // Adicionar rodapé
    const totalPages = pdf.getNumberOfPages();
    for (let i = 1; i <= totalPages; i++) {
      pdf.setPage(i);
      pdf.setFontSize(8);
      pdf.setTextColor(100, 100, 100);
      pdf.text(`Página ${i} de ${totalPages}`, pageWidth - 40, pageHeight - 10);
    }

    return Buffer.from(pdf.output('arraybuffer'));
  }
}