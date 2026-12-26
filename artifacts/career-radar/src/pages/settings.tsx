import { useEffect } from "react";
import { useTheme } from "next-themes";
import {
  useGetSettings,
  useUpdateSettings,
  getGetSettingsQueryKey,
  useGetProfile,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { Button } from "@/components/ui/button";
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Input } from "@/components/ui/input";
import { YourDataCard } from "@/components/settings/your-data-card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { toast } from "sonner";
import { AlertCircle, RefreshCw } from "lucide-react";
import {
  PreferencesForm,
  preferencesFrom,
} from "@/components/onboarding/preferences-form";
import { useSavePreferences } from "@/components/onboarding/use-save-preferences";
import { isDemoReadOnly } from "@/lib/demo";

/** The onboarding answer, editable later with the same control. */
function QueuePreferencesCard() {
  const { data: profile, isLoading } = useGetProfile();
  const { save, pending, error } = useSavePreferences();
  return (
    <Card>
      <CardHeader>
        <CardTitle>Today’s ten</CardTitle>
        <CardDescription>
          Which roles and cities the queue puts first.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="space-y-3">
            <Skeleton className="h-4 w-44" />
            <Skeleton className="h-10 w-72 rounded-full" />
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-10 w-full rounded-full" />
          </div>
        ) : (
          <PreferencesForm
            // Remount when the saved answer arrives, so the form starts from it.
            key={profile?.updatedAt ?? "new"}
            initial={preferencesFrom(profile)}
            submitLabel="Save"
            pending={pending}
            error={error}
            onSubmit={(value) =>
              save(value, () => toast.success("Today’s ten will follow this"))
            }
          />
        )}
      </CardContent>
    </Card>
  );
}

const settingsSchema = z.object({
  emailNotifications: z.boolean(),
  deadlineAlertDays: z.coerce.number().min(1).max(30),
  dailyApplicationTarget: z.coerce.number().min(1).max(100),
  theme: z.enum(["light", "dark", "system"]),
  timezone: z.string().min(1),
});

type SettingsFormValues = z.infer<typeof settingsSchema>;

export function SettingsPage() {
  // The theme is this device's choice (next-themes, localStorage), applied
  // the moment it is picked, like the toggle in the header and on the
  // landing. It is no longer read back from the server on load, which
  // overwrote whatever the visitor had just chosen with the toggle.
  const { theme = "light", setTheme } = useTheme();
  const queryClient = useQueryClient();
  const { data: settings, isLoading, isError, refetch } = useGetSettings();
  const updateSettings = useUpdateSettings();

  const form = useForm<SettingsFormValues>({
    resolver: zodResolver(settingsSchema),
    defaultValues: {
      emailNotifications: true,
      deadlineAlertDays: 3,
      dailyApplicationTarget: 10,
      theme: "light",
      timezone: "Asia/Kolkata",
    },
  });

  useEffect(() => {
    if (settings) {
      form.reset({
        emailNotifications: settings.emailNotifications,
        deadlineAlertDays: settings.deadlineAlertDays || 3,
        dailyApplicationTarget: settings.dailyApplicationTarget || 10,
        theme: (settings.theme as "light" | "dark" | "system") || "light",
        timezone: settings.timezone || "Asia/Kolkata",
      });
    }
  }, [settings, form]);

  const onSubmit = (data: SettingsFormValues) => {
    updateSettings.mutate(
      {
        data: {
          emailNotifications: data.emailNotifications,
          deadlineAlertDays: data.deadlineAlertDays,
          dailyApplicationTarget: data.dailyApplicationTarget,
          theme: theme as "light" | "dark" | "system",
          timezone: data.timezone,
        },
      },
      {
        onSuccess: () => {
          toast.success("Settings updated successfully");
          queryClient.invalidateQueries({ queryKey: getGetSettingsQueryKey() });
        },
        onError: (err) => {
          if (isDemoReadOnly(err)) return;
          toast.error("Failed to update settings", {
            description:
              err instanceof Error ? err.message : "Unknown error occurred",
          });
        },
      },
    );
  };

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div>
          <Skeleton className="h-8 w-48 mb-2" />
          <Skeleton className="h-4 w-64" />
        </div>
        <Card>
          <CardHeader>
            <Skeleton className="h-6 w-32 mb-2" />
            <Skeleton className="h-4 w-48" />
          </CardHeader>
          <CardContent className="space-y-6">
            {[...Array(4)].map((_, i) => (
              <div key={i} className="flex justify-between items-center">
                <div className="space-y-2">
                  <Skeleton className="h-4 w-32" />
                  <Skeleton className="h-3 w-48" />
                </div>
                <Skeleton className="h-8 w-12" />
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    );
  }

  if (isError) {
    return (
      <div className="flex flex-col items-center justify-center h-64 text-center space-y-4">
        <AlertCircle className="h-12 w-12 text-destructive" />
        <div className="space-y-2">
          <h2 className="text-xl font-semibold">Failed to load settings</h2>
        </div>
        <Button onClick={() => refetch()} variant="outline">
          <RefreshCw className="h-4 w-4 mr-2" />
          Retry
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-3xl">
      <div className="flex flex-col gap-1.5">
        <h1 className="text-[28px] font-medium leading-[1.15] tracking-[-0.03em] text-balance">
          Settings
        </h1>
        <p className="max-w-[62ch] text-[15px] leading-relaxed text-muted-foreground text-pretty">
          Appearance, alerts, your daily target, and what Today’s ten puts
          first.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Preferences</CardTitle>
          <CardDescription>
            Customize how CareerRadar works for you.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-8">
              <div className="space-y-6">
                <div className="flex flex-col justify-between gap-2 rounded-lg border p-4 sm:flex-row sm:items-center">
                  <div className="space-y-0.5">
                    <p
                      id="appearance-label"
                      className="text-base font-medium leading-none"
                    >
                      Appearance
                    </p>
                    <p className="text-sm text-muted-foreground">
                      Applies at once, on this device, here and on the home
                      page.
                    </p>
                  </div>
                  <Select value={theme} onValueChange={setTheme}>
                    <SelectTrigger
                      className="w-[180px]"
                      aria-labelledby="appearance-label"
                    >
                      <SelectValue placeholder="Select theme" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="light">Light</SelectItem>
                      <SelectItem value="dark">Dark</SelectItem>
                      <SelectItem value="system">Match my device</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <FormField
                  control={form.control}
                  name="emailNotifications"
                  render={({ field }) => (
                    <FormItem className="flex flex-row items-center justify-between rounded-lg border p-4">
                      <div className="space-y-0.5">
                        <FormLabel className="text-base">
                          Email notifications
                        </FormLabel>
                        <FormDescription>
                          Receive emails about upcoming deadlines.
                        </FormDescription>
                      </div>
                      <FormControl>
                        <Switch
                          checked={field.value}
                          onCheckedChange={field.onChange}
                        />
                      </FormControl>
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="deadlineAlertDays"
                  render={({ field }) => (
                    <FormItem className="flex flex-col justify-between rounded-lg border p-4 sm:flex-row sm:items-center">
                      <div className="space-y-0.5">
                        <FormLabel className="text-base">Alert days</FormLabel>
                        <FormDescription>
                          Days before a deadline to alert you.
                        </FormDescription>
                      </div>
                      <FormControl className="mt-2 sm:mt-0 w-[180px]">
                        <Input type="number" min={1} max={30} {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="dailyApplicationTarget"
                  render={({ field }) => (
                    <FormItem className="flex flex-col justify-between rounded-lg border p-4 sm:flex-row sm:items-center">
                      <div className="space-y-0.5">
                        <FormLabel className="text-base">
                          Daily application target
                        </FormLabel>
                        <FormDescription>
                          How many applications Today&apos;s ten asks of you
                          each day.
                        </FormDescription>
                      </div>
                      <FormControl className="mt-2 sm:mt-0 w-[180px]">
                        <Input
                          type="number"
                          min={1}
                          max={100}
                          data-testid="daily-target-input"
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="timezone"
                  render={({ field }) => (
                    <FormItem className="flex flex-col justify-between rounded-lg border p-4 sm:flex-row sm:items-center">
                      <div className="space-y-0.5">
                        <FormLabel className="text-base">Timezone</FormLabel>
                        <FormDescription>
                          Timezone for your deadlines.
                        </FormDescription>
                      </div>
                      <FormControl className="mt-2 sm:mt-0 w-[180px]">
                        <Input {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>

              <div className="flex justify-end">
                <Button type="submit" disabled={updateSettings.isPending}>
                  {updateSettings.isPending ? "Saving…" : "Save"}
                </Button>
              </div>
            </form>
          </Form>
        </CardContent>
      </Card>

      <QueuePreferencesCard />
      <YourDataCard />
    </div>
  );
}
