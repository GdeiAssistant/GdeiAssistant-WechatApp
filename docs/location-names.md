# 地区名称来源

本端随应用打包地区目录：界面显示译名，保存和提交的始终是业务代码，用户自由填写的文本不改写。

译名来自 [GeoNames 每日数据导出](https://download.geonames.org/export/dump/)（2026-10-06 快照），按 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) 使用并改编，署名 GeoNames（`https://www.geonames.org/`）。

匹配规则、覆盖数量，以及栃木、法属圭亚那、纽约市等更正的依据，四端共用主仓的[地区显示名来源与边界](https://github.com/GdeiAssistant/GdeiAssistant/blob/master/docs/i18n/location-names.md)。数据快照为主仓的 `frontend/scripts/location-names-geonames.json`；更新时四端一起改，逐条核对代码路径，不按位置猜测。
