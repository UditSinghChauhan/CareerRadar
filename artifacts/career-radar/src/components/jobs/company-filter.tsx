import { useEffect, useState } from "react";
import {
  getGetCompanyQueryKey,
  getListCompaniesQueryKey,
  useGetCompany,
  useListCompanies,
} from "@workspace/api-client-react";
import { keepPreviousData } from "@tanstack/react-query";
import { ChevronsUpDown } from "lucide-react";
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Button } from "@/components/ui/button";

/**
 * Picks one company by name. The list is searched on the server: there are
 * over a thousand, and a menu of the first hundred stopped at the letter B.
 */
export function CompanyFilter({
  companyId,
  onChange,
}: {
  companyId: string;
  onChange: (companyId: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [search, setSearch] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setSearch(typed.trim()), 250);
    return () => clearTimeout(timer);
  }, [typed]);

  const { data: current } = useGetCompany(companyId, {
    query: {
      queryKey: getGetCompanyQueryKey(companyId),
      enabled: companyId !== "",
      staleTime: Infinity,
    },
  });
  const params = { limit: 20, ...(search ? { search } : {}) };
  const { data: found, isPending } = useListCompanies(params, {
    query: {
      queryKey: getListCompaniesQueryKey(params),
      enabled: open,
      placeholderData: keepPreviousData,
    },
  });

  const choose = (id: string) => {
    onChange(id);
    setOpen(false);
    setTyped("");
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          role="combobox"
          aria-expanded={open}
          aria-label="Company"
          className="h-8 w-full justify-between rounded-md px-3 text-xs font-normal"
        >
          <span className="truncate">
            {companyId ? (current?.name ?? "…") : "All companies"}
          </span>
          <ChevronsUpDown className="h-3.5 w-3.5 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-[--radix-popover-trigger-width] min-w-56 p-0"
      >
        <Command shouldFilter={false}>
          <CommandInput
            placeholder="Search companies"
            value={typed}
            onValueChange={setTyped}
          />
          <CommandList>
            {!isPending && (
              <CommandEmpty>No company by that name.</CommandEmpty>
            )}
            {typed === "" && (
              <CommandItem value="all" onSelect={() => choose("")}>
                All companies
              </CommandItem>
            )}
            {found?.data.map(({ id, name }) => (
              <CommandItem key={id} value={id} onSelect={() => choose(id)}>
                {name}
              </CommandItem>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
