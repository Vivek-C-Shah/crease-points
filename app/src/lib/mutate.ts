import { useMutation, useQueryClient, type QueryKey } from "@tanstack/react-query";
import { Alert } from "react-native";

/**
 * useMutation with the app's defaults: errors show as an alert with the server's reason,
 * and the given query keys are refetched on success.
 */
export function useAction<TVars, TResult>(
  fn: (v: TVars) => Promise<TResult>,
  opts: { invalidate?: QueryKey[]; onSuccess?: (r: TResult, v: TVars) => void; errorTitle?: string } = {},
) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: async (r, v) => {
      await Promise.all((opts.invalidate || []).map((k) => qc.invalidateQueries({ queryKey: k })));
      opts.onSuccess?.(r, v);
    },
    onError: (e) => Alert.alert(opts.errorTitle || "Couldn't save", e instanceof Error ? e.message : String(e)),
  });
}
