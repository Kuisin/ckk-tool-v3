---
title: "Storage Location — User Manual"
description: "An app for registering warehouses and storage areas where things are kept, such as material warehouse A, and the shelves inside them. Stock is managed in these units."
screenshots: [master-storage-location-01, master-storage-location-new-01, master-storage-location-manage-01, master-storage-location-shelf-01, master-storage-location-map-01]
---
This app is for registering **warehouses and storage areas where things are kept**, such as 資材倉庫A (material warehouse A), and the **shelves** inside them. The operation code is `OL21`.

Stock is kept separately down to "which shelf in which storage location it is on". In the stock transfer of [inventory management (在庫台帳)](/manual/en/operations/inventory/inventory-management/user), you can move things between the places registered here.

> ⚠️ This app is in trial release. Depending on your environment, it may not be shown yet.

## The difference between three similar apps

There are three apps about places, and they are easy to mix up. Please take care.

| App | What you register | Example |
|--------|----------------|-----|
| [拠点 (Site)](/manual/en/operations/organization/plant/user) | The factory itself | Head office plant, second plant |
| [作業場所 (Work location)](/manual/en/operations/organization/work-location/user) | A place or machine inside the site where work is done | NC lathe no. 1, polishing area |
| **保管場所 (Storage location)** (this page) | A warehouse or shelf inside the site where things are kept | Shelf A-1 in material warehouse A |

**Places where things are kept** belong in this app; **places where people work** belong in the work location app.

## What you can do with this app

- For each site, you can register warehouses and storage areas (storage locations).
- You can register the **shelves** inside them.
- You can place a **mark** (a pin) for a storage location on the drawing of the site (the floor map).
- The storage locations and shelves you register become selectable as the place where stock is kept. They can also be chosen as 「**保管場所**」 (storage location — where the finished products are put) on a [work order](/manual/en/operations/production/work-order/user#field-storage-location).

## Words used on this page

- **Storage location** … a warehouse or storage area inside the site, for example 資材倉庫A (material warehouse A) or 出荷前置場 (pre-shipping area).
- **Shelf** … a section inside a storage location, for example A-1 or A-2. Stock is counted in units of "storage location + shelf".
- **Floor map** … the drawing of a floor of the site. The drawing itself is registered in [site (拠点)](/manual/en/operations/organization/plant/user).
- **Pin** … the mark placed on the drawing that shows where a storage location is.

As a diagram:

```mermaid
flowchart TD
  plant["Site"] --> loc["Storage location<br/>(e.g. material warehouse A)"]
  loc --> shelf["Shelf<br/>(e.g. A-1)"]
  plant --> map["Floor map<br/>(registered in the site app)"]
  loc -.->|"place a pin"| map
  shelf -.-> stock["Stock is counted per<br/>storage location + shelf"]
```

## Before you start

- You need the **master permission** to use this app.
- A storage location always belongs to one of the sites. Please register the [site (拠点)](/manual/en/operations/organization/plant/user) first.
- If you want to place a mark on a drawing, first register the drawing on the 「フロアマップ」 (floor maps) tab of the [site (拠点)](/manual/en/operations/organization/plant/user). You cannot add or swap drawings in this app.

## How to read the screen (list of all sites)

When you open the app, the storage locations of all the sites are shown together.

![List screen of storage locations](../../../assets/screenshots/master-storage-location-01.png)

- The list columns are **拠点** (site) / **コード** (code) / **名称** (name) / **棚数** (number of shelves) / **マップ配置** (placed on map) / **状態** (status).
- A storage location that has a mark on a drawing shows 「**配置済**」 (placed).
- Use the 「**コード・名称・拠点で検索**」 (search by code, name or site) box at the top to narrow down to the place you are looking for.
- Choose a site in 「**拠点を選択して管理**」 (choose a site to manage), or click a row in the list, and the screen changes to the management screen of that site.

## Register a storage location

You can register one from the list screen or from a site's management screen.

1. Press 「**新規作成**」 (New) at the top right of the list screen.
2. In 「**拠点**」 (site), choose the site this warehouse is in.
3. In 「**フロア**」 (floor), choose the floor you want to place it on. You can leave it empty.
4. Enter text that stands for this place in 「**コード**」 (code), for example `WH1`.
5. Enter the name of the warehouse in 「**名称（日本語）**」 (name, Japanese), for example 第一倉庫 (warehouse no. 1).
6. Enter a number in 「**表示順**」 (display order). A smaller number comes higher.
7. Press 「**保存**」 (Save).

![Screen for adding a storage location](../../../assets/screenshots/master-storage-location-new-01.png)

If you choose a floor and save, a mark is placed for the time being in the middle of that drawing. You can drag it to the right position later. For a site that has no drawing yet, 「**この拠点にはフロアマップがありません（ピンなしで作成）**」 (this site has no floor map; it will be created without a pin) is shown, and it is registered with no mark.

> 💡 From a site's management screen, pressing 「**保管場所を追加**」 (Add storage location) registers it directly inside that site. The box for choosing a site does not appear.

## The management screen for each site

When you choose a site, the screen becomes the one where you manage that site's storage locations and shelves together.

![Management screen for storage locations](../../../assets/screenshots/master-storage-location-manage-01.png)

- The storage locations are shown as cards. A card shows the name, the code and the remarks. A place you have made inactive shows 「**無効**」 (inactive).
- At the right of a card there are the 「**棚を追加**」 (Add shelf), 「**編集**」 (Edit) and 「**削除**」 (Delete) buttons.
- The shelves you register are lined up inside the card as small tags with the code and the name. Use the buttons on a tag to edit or delete it.

## Register a shelf

1. On the card of the storage location you want to add a shelf to, press 「**棚を追加**」 (Add shelf).
2. Enter text that stands for the shelf in 「**棚コード**」 (shelf code), for example `A-1`.
3. If you want to give it a name, enter it in 「**名称（任意）（日本語）**」 (name, optional, Japanese). It can be left empty.
4. Enter a number in 「**表示順**」 (display order).
5. Press 「**保存**」 (Save).

![Screen for adding a shelf](../../../assets/screenshots/master-storage-location-shelf-01.png)

## Place a mark on the drawing

A site's management screen has a section called 「**フロアマップ配置**」 (floor map placement). Here you can show where a storage location is in the site on the drawing.

![Floor map placement screen](../../../assets/screenshots/master-storage-location-map-01.png)

- Below the drawing, the storage locations that are not placed yet are lined up as 「**〈名称〉 を配置**」 (Place <name>) buttons. Press one and a mark appears in the middle of the drawing.
- You can **drag** a mark to any position you like.
- The storage locations you have placed are lined up as tags below the drawing. Press the 「×」 on a tag and it comes off the drawing.
- When there are two or more floors, you can switch floors with the tabs at the top. You can also show another floor's drawing faintly on top with 「**重ね表示**」 (Overlay).

When there is no drawing yet, 「**この拠点にはフロアマップがありません。拠点マスタ (OS11) の「フロアマップ」タブでフロアと図面を登録してください。**」 (this site has no floor map; please register a floor and a drawing on the "floor maps" tab of the site master (OS11)) is shown.

## Input fields

Every field on the Storage location screen.

| Field | What to enter |
|-------|---------------|
| [Site / floor](#field-plant) | Which site and floor the location is on |
| [Code / name](#field-code) | The location's code and name |
| [Sort order](#field-sort-order) | Order in the pick list |
| [Active / notes](#field-active) | Turning it off removes it from storage pick lists |

### Site / floor [#field-plant]

Which site and floor the location is on. **Stock is located down to this level.**

### Code / name [#field-code]

The location's code and name. Once registered, it can be picked as where stock is kept.

### Sort order [#field-sort-order]

Order in the pick list. Smaller comes first. Putting frequently used places at the top makes them quicker to pick.

### Active / notes [#field-active]

Turning it off removes it from storage pick lists. Notes are free text.

## Questions and problems

**Q. I see 「この保管場所を参照するデータ（在庫・指示書）が存在するため削除できません（在庫移動で空にするか、無効化してください）」 (this storage location cannot be deleted because data (stock, work orders) refers to it; empty it with a stock transfer, or deactivate it).**
A. There is still stock in that place, or a work order has that place chosen as its 「**保管場所**」 (storage location). Either move the contents to another place with a stock transfer in [inventory management (在庫台帳)](/manual/en/operations/inventory/inventory-management/user) to empty it, or turn off 「**有効**」 (active) on the edit screen to make it inactive. When you delete a shelf, the message is 「**この棚を参照する在庫があるため削除できません（在庫移動で空にするか、無効化してください）**」 (this shelf cannot be deleted because stock refers to it). Handle it the same way.

**Q. If I delete a storage location, what happens to the shelves inside it?**
A. They are deleted with it. The confirmation screen shows how many shelves will be deleted. This cannot be undone.

**Q. There is no button for uploading a drawing.**
A. Registering and swapping drawings is done in the [site (拠点)](/manual/en/operations/organization/plant/user) app. In this app you can only place marks on a drawing that is already registered.

**Q. The 「マップ配置」 (placed on map) column in the list stays empty.**
A. That storage location is not placed on a drawing yet. Press 「〈名称〉 を配置」 (Place <name>) in 「フロアマップ配置」 (floor map placement) on the site's management screen. Once it is placed, the column changes to 「**配置済**」 (placed).

**Q. When I tried to place a mark, I saw 「フロアマップが保管場所の拠点と一致しません」 (the floor map does not match the site of the storage location).**
A. You are trying to place it on the drawing of another site. Open the management screen of the site where that storage location is, and place it again.

**Q. The shelf I made does not appear on the stock entry screen.**
A. Please check whether 「**有効**」 (active) is turned off for that shelf. Inactive shelves do not appear in the choices.

**Q. Where do I register machines and places where work is done?**
A. Not in this app. You register them in [work location (作業場所)](/manual/en/operations/organization/work-location/user).

<!-- permissions:start -->
## Permissions required

Using this screen requires the **Master data** (`master`) permission.

| What you want to do | Permission needed |
| --- | --- |
| Open the screen, view lists and details | Master data — View |
| Add, change or delete | Master data — Create / Edit / Delete |

Viewing only needs *View*. Where a screen offers adding, changing or deleting, each of those needs its matching permission.

Permissions come through roles. If something is missing, ask an administrator.

For the whole picture see [Permissions and roles](../../../permissions).
<!-- permissions:end -->
