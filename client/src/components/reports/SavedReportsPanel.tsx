import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { Cloud, Download, FileSpreadsheet, FileText, FileJson, Trash2, RefreshCw, Loader2 } from "lucide-react";

interface SavedReport {
  key: string;
  filename: string;
  size: number;
  lastModified: string | null;
}

interface SavedReportsResponse {
  configured: boolean;
  reports: SavedReport[];
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function getFileMeta(filename: string) {
  const lower = filename.toLowerCase();
  if (lower.endsWith(".pdf")) {
    return { icon: FileText, label: "PDF", badgeClass: "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300" };
  }
  if (lower.endsWith(".xlsx") || lower.endsWith(".xls")) {
    return { icon: FileSpreadsheet, label: "Excel", badgeClass: "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300" };
  }
  return { icon: FileJson, label: "JSON", badgeClass: "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300" };
}

export default function SavedReportsPanel() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [exportingFormat, setExportingFormat] = useState<string | null>(null);

  const { data, isLoading, refetch, isFetching } = useQuery<SavedReportsResponse>({
    queryKey: ["/api/reports/saved"],
    queryFn: async () => {
      const res = await fetch("/api/reports/saved", { credentials: "include" });
      if (!res.ok) throw new Error("Erro ao listar relatórios salvos");
      return res.json();
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (key: string) => {
      await apiRequest("DELETE", "/api/reports/saved", { key });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/reports/saved"] });
      toast({
        title: "Relatório excluído",
        description: "O arquivo foi removido da nuvem com sucesso.",
      });
    },
    onError: () => {
      toast({
        title: "Erro ao excluir",
        description: "Não foi possível excluir este relatório.",
        variant: "destructive",
      });
    },
  });

  const handleGenerateReport = async (format: "pdf" | "excel" | "json") => {
    try {
      setExportingFormat(format);
      const response = await fetch(`/api/export?format=${format}`, {
        method: "GET",
        credentials: "include",
      });
      if (!response.ok) throw new Error("Falha ao gerar relatório");

      const contentDisposition = response.headers.get("Content-Disposition");
      const filenameMatch = contentDisposition?.match(/filename="(.+)"/);
      const fallbackExt = format === "excel" ? "xlsx" : format;
      const filename = filenameMatch?.[1] || `finanfamily-relatorio.${fallbackExt}`;

      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);

      toast({
        title: "Relatório gerado!",
        description: "Download iniciado e cópia arquivada automaticamente na nuvem.",
      });

      // Atualiza a lista após o upload em segundo plano concluir
      setTimeout(() => {
        queryClient.invalidateQueries({ queryKey: ["/api/reports/saved"] });
      }, 1500);
    } catch {
      toast({
        title: "Erro na exportação",
        description: "Não foi possível gerar o relatório agora.",
        variant: "destructive",
      });
    } finally {
      setExportingFormat(null);
    }
  };

  const reports = data?.reports || [];
  const configured = data?.configured ?? true;

  return (
    <div className="space-y-6">
      <Card className="rounded-3xl border-none glass shadow-lg overflow-hidden">
        <CardHeader className="bg-gradient-to-r from-blue-50/80 to-indigo-50/80 dark:from-white/5 dark:to-white/10 border-b border-white/40 px-6 py-5">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="p-3 bg-blue-500/10 rounded-2xl text-blue-600 dark:text-blue-400 border border-blue-500/20">
                <Cloud className="w-6 h-6" />
              </div>
              <div>
                <CardTitle className="text-lg font-black text-[#0a2342] dark:text-white uppercase tracking-tight">
                  Relatórios na Nuvem (MinIO)
                </CardTitle>
                <CardDescription className="text-xs">
                  Gere novos relatórios e acesse o histórico arquivado com segurança.
                </CardDescription>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                onClick={() => handleGenerateReport("pdf")}
                disabled={exportingFormat !== null}
                className="rounded-xl bg-red-600 hover:bg-red-700 text-white"
              >
                {exportingFormat === "pdf" ? <Loader2 className="w-4 h-4 mr-1.5 animate-spin" /> : <FileText className="w-4 h-4 mr-1.5" />}
                Gerar PDF
              </Button>
              <Button
                size="sm"
                onClick={() => handleGenerateReport("excel")}
                disabled={exportingFormat !== null}
                className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white"
              >
                {exportingFormat === "excel" ? <Loader2 className="w-4 h-4 mr-1.5 animate-spin" /> : <FileSpreadsheet className="w-4 h-4 mr-1.5" />}
                Gerar Excel
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => handleGenerateReport("json")}
                disabled={exportingFormat !== null}
                className="rounded-xl"
              >
                {exportingFormat === "json" ? <Loader2 className="w-4 h-4 mr-1.5 animate-spin" /> : <FileJson className="w-4 h-4 mr-1.5" />}
                Backup JSON
              </Button>
              <Button
                size="icon"
                variant="ghost"
                onClick={() => refetch()}
                disabled={isFetching}
                className="rounded-xl"
                title="Atualizar lista"
              >
                <RefreshCw className={`w-4 h-4 ${isFetching ? "animate-spin" : ""}`} />
              </Button>
            </div>
          </div>
        </CardHeader>

        <CardContent className="p-6">
          {isLoading ? (
            <div className="space-y-3 animate-pulse">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-16 rounded-2xl bg-muted/60" />
              ))}
            </div>
          ) : !configured ? (
            <div className="text-center py-10 text-muted-foreground">
              <Cloud className="w-10 h-10 mx-auto mb-3 opacity-40" />
              <p className="font-medium">Armazenamento MinIO/S3 não configurado no ambiente.</p>
              <p className="text-xs mt-1">Os relatórios continuam podendo ser baixados diretamente pelos botões acima.</p>
            </div>
          ) : reports.length === 0 ? (
            <div className="text-center py-10 text-muted-foreground">
              <Cloud className="w-10 h-10 mx-auto mb-3 opacity-40" />
              <p className="font-medium">Nenhum relatório arquivado ainda</p>
              <p className="text-xs mt-1">Clique em Gerar PDF, Excel ou Backup JSON para salvar seu primeiro arquivo na nuvem.</p>
            </div>
          ) : (
            <div className="divide-y divide-border/60 rounded-2xl border border-border/60 overflow-hidden bg-background/60">
              {reports.map((report) => {
                const { icon: Icon, label, badgeClass } = getFileMeta(report.filename);
                const cleanName = report.filename.replace(/^\d+-/, "");
                return (
                  <div
                    key={report.key}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 hover:bg-muted/40 transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="p-2.5 rounded-xl bg-muted/70 shrink-0">
                        <Icon className="w-5 h-5 text-foreground/80" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="font-semibold text-sm truncate">{cleanName}</p>
                          <Badge variant="secondary" className={`text-[10px] font-bold ${badgeClass}`}>
                            {label}
                          </Badge>
                        </div>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          {formatFileSize(report.size)}
                          {report.lastModified && (
                            <> • {new Date(report.lastModified).toLocaleString("pt-BR")}</>
                          )}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <Button
                        size="sm"
                        variant="outline"
                        asChild
                        className="rounded-xl"
                      >
                        <a
                          href={`/api/reports/saved/download?key=${encodeURIComponent(report.key)}`}
                          download={cleanName}
                        >
                          <Download className="w-4 h-4 mr-1.5" />
                          Baixar
                        </a>
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="rounded-xl text-destructive hover:text-destructive hover:bg-destructive/10"
                        onClick={() => deleteMutation.mutate(report.key)}
                        disabled={deleteMutation.isPending}
                        title="Excluir relatório"
                      >
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
