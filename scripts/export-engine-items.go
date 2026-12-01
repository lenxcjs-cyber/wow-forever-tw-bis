// Export only metadata required to align compact addon equipment to native slots.
package main

import (
 "encoding/json"
 "os"
 "github.com/wowsims/forever/assets/database"
)

func main() {
 db := database.Load()
 items := make(map[int32][]int32)
 setIds := make(map[int32]int32)
 baselineItems := make(map[int32][]any)
 // Version-matched database links only; a link is not proof of a simulated effect.
 itemAuraLinks := make(map[int32][]int32)
 for _, item := range db.Items {
  if item.Id > 0 {
   row := []int32{int32(item.Type), int32(item.HandType), int32(item.WeaponType), int32(item.ArmorType), int32(item.RangedWeaponType), item.ReqLvl}
   for _, class := range item.ClassAllowlist { row = append(row, int32(class)) }
   items[item.Id] = row
   setIds[item.Id] = item.SetId
   seen := make(map[int32]bool)
   for _, effect := range item.ItemEffects {
    for e := effect; e != nil; e = e.GetStackingAura() {
     id := e.GetBuffId()
     if id > 0 && !seen[id] { itemAuraLinks[item.Id] = append(itemAuraLinks[item.Id], id); seen[id] = true }
    }
   }
   level := item.Ilvl
   if base := item.ScalingOptions[0]; base != nil && base.Ilvl > 0 { level = base.Ilvl }
   baselineItems[item.Id] = []any{item.Name, level, int32(item.Quality), item.SetName}
  }
 }
 suffixes := make(map[int32]bool)
 for _, suffix := range db.RandomSuffixes { suffixes[suffix.Id] = true }
 enchants := make(map[int32]bool)
 for _, enchant := range db.Enchants { enchants[enchant.EffectId] = true }
 json.NewEncoder(os.Stdout).Encode(map[string]any{"metadataVersion":2,"items":items,"setIds":setIds,"baselineItems":baselineItems,"itemAuraLinks":itemAuraLinks,"suffixes":suffixes,"enchants":enchants})
}
