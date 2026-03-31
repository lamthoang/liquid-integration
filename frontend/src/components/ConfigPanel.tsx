import { useState, useEffect } from "react";
import { useSessionStore } from "../stores/sessionStore";
import type {
  SchemaTemplate,
  CatalogInfo,
  SchemaInfo,
  TargetTable,
} from "../types";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Separator } from "@/components/ui/separator";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  Database,
  Upload,
  ChevronRight,
  ChevronDown,
  Check,
  FileJson,
  Loader2,
  Table2,
  Columns3,
} from "lucide-react";

function SchemaTableDetail({ table }: { table: TargetTable }) {
  const [open, setOpen] = useState(false);

  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <CollapsibleTrigger className="w-full text-left">
        <div className="flex items-center gap-2 py-2 px-3 rounded-md hover:bg-muted/50 transition-colors cursor-pointer">
          {open ? (
            <ChevronDown className="w-3.5 h-3.5 text-muted-foreground flex-shrink-0" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5 text-muted-foreground flex-shrink-0" />
          )}
          <Table2 className="w-3.5 h-3.5 text-primary flex-shrink-0" />
          <span className="font-mono text-sm font-medium">{table.name}</span>
          <Badge variant="secondary" className="text-[10px] ml-auto">
            {table.columns.length} cols
          </Badge>
        </div>
      </CollapsibleTrigger>
      <CollapsibleContent>
        <div className="ml-9 mr-2 mb-2">
          {table.description && (
            <p className="text-xs text-muted-foreground mb-2 italic">
              {table.description}
            </p>
          )}
          <div className="border rounded-md overflow-hidden">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-muted/50 border-b">
                  <th className="text-left px-3 py-1.5 font-medium text-muted-foreground w-[30%]">
                    Column
                  </th>
                  <th className="text-left px-3 py-1.5 font-medium text-muted-foreground w-[20%]">
                    Type
                  </th>
                  <th className="text-left px-3 py-1.5 font-medium text-muted-foreground w-[50%]">
                    Description
                  </th>
                </tr>
              </thead>
              <tbody>
                {table.columns.map((col, idx) => (
                  <tr
                    key={col.name}
                    className={idx % 2 === 0 ? "" : "bg-muted/20"}
                  >
                    <td className="px-3 py-1.5 font-mono">{col.name}</td>
                    <td className="px-3 py-1.5">
                      <Badge
                        variant="outline"
                        className="text-[10px] font-mono"
                      >
                        {col.type}
                      </Badge>
                    </td>
                    <td className="px-3 py-1.5 text-muted-foreground break-words whitespace-normal">
                      {col.description || "--"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}

export default function ConfigPanel({ inline }: { inline?: boolean }) {
  const {
    targetSchema,
    setTargetSchema,
    sourceCatalog,
    setSourceCatalog,
    sourceSchema,
    setSourceSchema,
    setPhase,
    setSidePanel,
  } = useSessionStore();

  const [templates, setTemplates] = useState<SchemaTemplate[]>([]);
  const [catalogs, setCatalogs] = useState<CatalogInfo[]>([]);
  const [schemas, setSchemas] = useState<SchemaInfo[]>([]);
  const [loading, setLoading] = useState(false);
  const [customInput, setCustomInput] = useState("");
  const [customFormat, setCustomFormat] = useState<"json" | "yaml" | "ddl">(
    "json"
  );

  useEffect(() => {
    fetch("/api/schemas/templates")
      .then((r) => r.json())
      .then((d) => setTemplates(d.templates || []));
    fetch("/api/catalogs")
      .then((r) => r.json())
      .then((d) => setCatalogs(d.catalogs || []));
  }, []);

  useEffect(() => {
    if (sourceCatalog) {
      fetch(`/api/catalogs/${sourceCatalog}/schemas`)
        .then((r) => r.json())
        .then((d) => setSchemas(d.schemas || []));
    }
  }, [sourceCatalog]);

  const loadTemplate = async (id: string) => {
    setLoading(true);
    const res = await fetch(`/api/schemas/templates/${id}`);
    const schema = await res.json();
    setTargetSchema(schema);
    setLoading(false);
  };

  const parseCustom = async () => {
    setLoading(true);
    const res = await fetch("/api/schemas/parse", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: customInput, format: customFormat }),
    });
    const data = await res.json();
    if (data.schema) setTargetSchema(data.schema);
    setLoading(false);
  };

  const configured = targetSchema && sourceCatalog && sourceSchema;
  const totalCols = targetSchema
    ? targetSchema.tables.reduce((s, t) => s + t.columns.length, 0)
    : 0;

  const targetSchemaSection = (
    <section className="space-y-3">
      <div className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-muted-foreground">
        <FileJson className="w-4 h-4" />
        Target Schema
      </div>

      {targetSchema ? (
        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <CardTitle className="text-base">{targetSchema.name}</CardTitle>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setTargetSchema(null)}
                className="text-muted-foreground"
              >
                Change
              </Button>
            </div>
            {targetSchema.description && (
              <p className="text-xs text-muted-foreground">
                {targetSchema.description}
              </p>
            )}
          </CardHeader>
          <CardContent className="pt-0 space-y-1">
            <div className="flex items-center gap-3 text-xs text-muted-foreground mb-2 px-1">
              <span className="flex items-center gap-1">
                <Table2 className="w-3 h-3" />
                {targetSchema.tables.length} tables
              </span>
              <span className="flex items-center gap-1">
                <Columns3 className="w-3 h-3" />
                {totalCols} columns
              </span>
            </div>
            <div className="border rounded-md divide-y">
              {targetSchema.tables.map((t) => (
                <SchemaTableDetail key={t.name} table={t} />
              ))}
            </div>
          </CardContent>
        </Card>
      ) : (
        <Tabs defaultValue="templates">
          <TabsList>
            <TabsTrigger value="templates">Templates</TabsTrigger>
            <TabsTrigger value="custom">Custom Schema</TabsTrigger>
          </TabsList>
          <TabsContent value="templates" className="space-y-2 mt-3">
            {templates.map((t) => (
              <Card
                key={t.id}
                className="cursor-pointer hover:border-primary/50 transition-colors"
                onClick={() => !loading && loadTemplate(t.id)}
              >
                <CardContent className="p-4 flex items-center justify-between">
                  <div>
                    <p className="font-medium">{t.name}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {t.description} -- {t.table_count} tables
                    </p>
                  </div>
                  <ChevronRight className="w-4 h-4 text-muted-foreground" />
                </CardContent>
              </Card>
            ))}
          </TabsContent>
          <TabsContent value="custom" className="space-y-3 mt-3">
            <div className="flex gap-2">
              {(["json", "yaml", "ddl"] as const).map((f) => (
                <Button
                  key={f}
                  variant={customFormat === f ? "secondary" : "ghost"}
                  size="sm"
                  onClick={() => setCustomFormat(f)}
                >
                  {f.toUpperCase()}
                </Button>
              ))}
            </div>
            <Textarea
              value={customInput}
              onChange={(e) => setCustomInput(e.target.value)}
              placeholder={`Paste your ${customFormat.toUpperCase()} schema definition here...`}
              className="h-40 font-mono text-sm resize-none"
            />
            <Button
              onClick={parseCustom}
              disabled={!customInput.trim() || loading}
            >
              {loading ? (
                <Loader2 className="w-4 h-4 animate-spin mr-1.5" />
              ) : (
                <Upload className="w-4 h-4 mr-1.5" />
              )}
              Parse Schema
            </Button>
          </TabsContent>
        </Tabs>
      )}
    </section>
  );

  const sourceSection = (
    <section className="space-y-3">
      <div className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-muted-foreground">
        <Database className="w-4 h-4" />
        Source Data (Unity Catalog)
      </div>
      <Card>
        <CardContent className="p-4 space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs text-muted-foreground">Catalog</label>
            <Select
              value={sourceCatalog || ""}
              onValueChange={(v: string | null) => {
                if (v) {
                  setSourceCatalog(v);
                  setSourceSchema("");
                }
              }}
            >
              <SelectTrigger>
                <SelectValue placeholder="Select catalog..." />
              </SelectTrigger>
              <SelectContent>
                {catalogs.map((c) => (
                  <SelectItem key={c.name} value={c.name}>
                    {c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs text-muted-foreground">Schema</label>
            <Select
              value={sourceSchema || ""}
              onValueChange={(v: string | null) => v && setSourceSchema(v)}
              disabled={!sourceCatalog}
            >
              <SelectTrigger>
                <SelectValue placeholder="Select schema..." />
              </SelectTrigger>
              <SelectContent>
                {schemas.map((s) => (
                  <SelectItem key={s.name} value={s.name}>
                    {s.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {sourceCatalog && sourceSchema && (
            <div className="flex items-center gap-2 pt-1">
              <Badge variant="outline" className="font-mono text-xs">
                {sourceCatalog}.{sourceSchema}
              </Badge>
              <Check className="w-3.5 h-3.5 text-green-400" />
            </div>
          )}
        </CardContent>
      </Card>
    </section>
  );

  if (inline) {
    return (
      <div className="p-4 space-y-6">
        {targetSchemaSection}
        <Separator />
        {sourceSection}
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto p-8 mt-4 space-y-6">
      <div className="text-center space-y-2">
        <h2 className="text-2xl font-bold">Configure Your Integration</h2>
        <p className="text-muted-foreground">
          Define your target schema and select a source to explore
        </p>
      </div>

      <div className="grid grid-cols-[1fr_auto_1fr] gap-0 items-start">
        <div className="pr-6">{targetSchemaSection}</div>
        <Separator orientation="vertical" className="h-full min-h-[200px]" />
        <div className="pl-6">{sourceSection}</div>
      </div>

      {configured && (
        <Button
          className="w-full"
          onClick={() => {
            setPhase("exploration");
            setSidePanel(null);
          }}
        >
          <Check className="w-4 h-4 mr-1.5" />
          Start Exploration
        </Button>
      )}
    </div>
  );
}
